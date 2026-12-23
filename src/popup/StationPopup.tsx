import { useEffect, useState } from 'preact/hooks';
import { BRAND_BY_ID } from '../../shared/brands';
import { FUELS, type FuelCode } from '../../shared/fuels';
import { FLAG_AUTOMATE_24, FLAG_HIGHWAY, type StationDetail, type ZonesFile } from '../../shared/schema';
import { SERVICES, decodeServices } from '../../shared/services';
import { fromEpochMinutes } from '../../shared/time';
import type { StationTable } from '../data';
import { loadDetails } from '../details';
import { fillGain, fillLabel, fillResult, fillValue, gainText, type Fill } from '../fill';
import { detourText, tripLabel, type Detours } from '../detour';
import { ago, euro } from '../format';
import { liveOthers } from '../live-es';
import { PriceHistory } from './PriceHistory';
import { DAY_NAMES, formatDay, openState, parisClock, stationNow } from '../hours';

export const STALE_MS = 48 * 3600e3;

interface Props {
  table: StationTable;
  zones: ZonesFile;
  i: number;
  fuel: FuelCode;
  /** Calculateur de plein (D52) : saisie, prix moyen de la zone choisie et son nom ; coûts trajet compris (D55). */
  plein: { fill: Fill; avg: number | null; zone: string; detours: Detours | null } | null;
}

const SERVICE_LABEL = new Map(SERVICES.map((s) => [s.id, s.label]));
const OPEN_LABEL = { open: 'Ouvert', closed: 'Fermé', unknown: 'Horaires non communiqués' } as const;

/** Liens d'itinéraire vers les applications de navigation (aucune clé, aucune donnée envoyée par l'app). */
export function routeLinks(lat: number, lon: number) {
  const ll = `${lat.toFixed(6)},${lon.toFixed(6)}`;
  return [
    ['Google Maps', `https://www.google.com/maps/dir/?api=1&destination=${ll}`],
    ['Waze', `https://waze.com/ul?ll=${ll}&navigate=yes`],
    ['Apple Plans', `https://maps.apple.com/?daddr=${ll}`],
  ] as const;
}

export function StationPopup({ table: t, zones, i, fuel, plein }: Props) {
  const [detail, setDetail] = useState<StationDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const zone = t.zones[t.zone[i]!]!;
  const id = t.id[i]!;

  useEffect(() => {
    let alive = true;
    loadDetails(t.country, zone)
      .then((d) => alive && setDetail(d.items[String(id)] ?? null))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [t.country, zone, id]);

  const now = Date.now();
  const brand = BRAND_BY_ID.get(t.brands[t.brand[i]!]!)?.label ?? '';
  const commune = zones.communes[t.commune[i]!]?.[1];
  const flags = t.flags[i]!;
  const state = openState(detail?.hours, stationNow(t.country, zone, now));
  const today = parisClock(stationNow(t.country, zone, now)).day;
  const services = decodeServices(t.services[i]!);
  const name = detail?.name && detail.name.toLowerCase() !== brand.toLowerCase() ? detail.name : null;

  const fi = t.fuels.indexOf(fuel);
  const current = t.ruptTemp[i]! & (1 << fi) ? NaN : t.price[fi]![i]!;
  const gain = plein?.avg && !Number.isNaN(current) ? fillGain(plein.fill, current, plein.avg) : null;

  const detour = plein?.detours?.byStation.get(i);

  const other = (t.country === 'ES' ? liveOthers(id) : undefined) ?? detail?.other;

  const rows = t.fuels.map((f, fi) => {
    const bit = 1 << fi;
    const price = t.price[fi]![i]!;
    const time = t.time[fi]![i]!;
    const temp = (t.ruptTemp[i]! & bit) !== 0;
    if (t.ruptDef[i]! & bit || (Number.isNaN(price) && !temp)) return null;
    const since = detail?.rupt?.[f]?.[1];
    return (
      <tr key={f} class={f === fuel ? 'current' : ''}>
        <th>
          <span class="fuel-chip" style={{ '--fuel': FUELS[f].color }}>
            {FUELS[f].label}
          </span>
        </th>
        {temp || Number.isNaN(price) ? (
          <td colSpan={2} class="rupture">
            Rupture{since ? ` depuis le ${new Date(fromEpochMinutes(since)).toLocaleDateString('fr-FR')}` : ''}
          </td>
        ) : (
          <>
            <td class="price">{euro(price)}</td>
            <td class={`when ${time && now - time > STALE_MS ? 'stale' : ''}`} title={time ? new Date(time).toLocaleString('fr-FR') : ''}>
              {time ? ago(time, now) : ''}
              {time > 0 && now - time > STALE_MS && <span class="badge-stale">ancien</span>}
            </td>
          </>
        )}
      </tr>
    );
  });

  return (
    <div class="station-popup">
      <header>
        <h3>{brand}</h3>
        {name && <p class="name">{name}</p>}
        <p class="addr">
          {detail ? `${detail.addr}, ${detail.cp} ${detail.city}` : (commune ?? '')}
          {failed && <span class="muted"> (détail indisponible)</span>}
        </p>
        <p class="tags">
          <span class={`open ${state}`}>{OPEN_LABEL[state]}</span>
          {flags & FLAG_AUTOMATE_24 ? <span class="tag">Automate 24/24</span> : null}
          {flags & FLAG_HIGHWAY ? <span class="tag">Autoroute</span> : null}
        </p>
      </header>

      <table class="prices">
        <tbody>{rows}</tbody>
      </table>
      {plein && gain !== null && (
        <p class="fill-line">
          {fillLabel(plein.fill)} de {FUELS[fuel].label} : <b>{fillValue(plein.fill, fillResult(plein.fill, current))}</b>
          <span class={gain >= 0.005 ? 'good' : gain <= -0.005 ? 'bad' : ''}>
            {gainText(plein.fill, gain)} ({plein.zone})
          </span>
        </p>
      )}
      {plein?.detours && detour && (
        <p class="fill-line">
          Trajet compris ({tripLabel(detour)}) : <b>{fillValue(plein.fill, detour.result)}</b>
          <span class={detour.gain > 0 ? 'good' : detour.gain < 0 ? 'bad' : ''}>
            {i === plein.detours.nearest.i ? 'station la plus proche' : detourText(plein.fill, detour.gain)}
            {i === plein.detours.best.i ? ' · la plus rentable' : ''}
          </span>
        </p>
      )}
      {t.country === 'ES' && (
        <p class="muted small es-note">
          Espagne : l'heure indiquée est celle du relevé du ministère, pas celle du changement de prix. Les ruptures ne sont pas
          communiquées.
        </p>
      )}
      {other?.length ? (
        <table class="prices other">
          <tbody>
            {other.map(([label, p, tm]) => (
              <tr key={label}>
                <th>{label}</th>
                <td class="price">{euro(p / 1000)}</td>
                <td class="when">{tm ? ago(fromEpochMinutes(tm), now) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <PriceHistory
        key={`${t.country}/${id}`}
        country={t.country}
        zone={zone}
        id={id}
        fuel={fuel}
        price={current}
      />

      {detail?.hours && (
        <details class="more">
          <summary>Horaires</summary>
          <ul class="hours">
            {DAY_NAMES.map((d, k) => (
              <li key={d} class={k === today ? 'today' : ''}>
                <span>{d}</span>
                <span>{formatDay(detail.hours!.days[k])}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {services.length > 0 && (
        <details class="more">
          <summary>Services ({services.length})</summary>
          <p class="services">
            {services.map((s) => (
              <span class="tag" key={s}>
                {SERVICE_LABEL.get(s)}
              </span>
            ))}
          </p>
        </details>
      )}

      <nav class="routes" aria-label="Itinéraire">
        {routeLinks(t.lat[i]!, t.lon[i]!).map(([label, href]) => (
          <a key={label} href={href} target="_blank" rel="noopener noreferrer">
            {label}
          </a>
        ))}
      </nav>
    </div>
  );
}
