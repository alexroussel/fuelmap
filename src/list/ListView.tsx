import { useMemo, useState } from 'preact/hooks';
import { BRAND_BY_ID } from '../../shared/brands';
import type { ZonesFile } from '../../shared/schema';
import type { StationTable } from '../data';
import { distanceKm, type PriceStats } from '../filter';
import { fillLabel, fillResult, fillValue, type Fill } from '../fill';
import { tripLabel, type Detours } from '../detour';
import { ago, euro, int } from '../format';
import { STALE_MS } from '../popup/StationPopup';

interface Props {
  table: StationTable;
  zones: ZonesFile;
  indices: Int32Array;
  fuelIndex: number;
  stats: PriceStats | null;
  fill: Fill;
  near: { lat: number; lon: number } | null;
  /** Coûts trajet compris (D55), en mode « Autour de moi ». */
  detours: Detours | null;
  onPick: (i: number) => void;
}

type SortBy = 'price' | 'distance' | 'detour';

const PAGE = 100;

/** Stations de la sélection triées par prix (rupture en fin de liste), ou par distance ou coût trajet compris en mode « Autour de moi ». */
export function sortStations(t: StationTable, indices: Int32Array, fi: number, by: SortBy, near: { lat: number; lon: number } | null, trips: Detours | null = null) {
  const bit = 1 << fi;
  const rows = Array.from(indices, (i) => {
    const p = t.price[fi]![i]!;
    const rupture = (t.ruptTemp[i]! & bit) !== 0 || Number.isNaN(p);
    return { i, price: rupture ? Infinity : p, rupture, dist: near ? distanceKm(near.lat, near.lon, t.lat[i]!, t.lon[i]!) : NaN };
  });
  if (by === 'detour' && trips) {
    const gain = (i: number) => trips.byStation.get(i)?.gain ?? -Infinity;
    // Ruptures (sans gain) à la fin ; à égalité, la plus proche.
    return rows.sort((a, b) => Number(a.rupture) - Number(b.rupture) || (a.rupture ? 0 : gain(b.i) - gain(a.i)) || a.dist - b.dist);
  }
  rows.sort((a, b) => (by === 'distance' && near ? a.dist - b.dist : a.price - b.price || a.i - b.i));
  return rows;
}

export function ListView({ table: t, zones, indices, fuelIndex, stats, fill, near, detours, onPick }: Props) {
  const [by, setBy] = useState<SortBy>(near ? 'distance' : 'price');
  const [shown, setShown] = useState(PAGE);
  const sortBy = near ? by : 'price';
  const rows = useMemo(() => sortStations(t, indices, fuelIndex, sortBy, near, detours), [t, indices, fuelIndex, sortBy, near, detours]);
  const now = Date.now();

  return (
    <section class="list-view" aria-label="Liste des stations">
      <header class="list-head">
        {stats ? (
          <dl class="list-stats">
            <div>
              <dt>Min</dt>
              <dd>{euro(stats.min)}</dd>
            </div>
            <div>
              <dt>Moyen</dt>
              <dd>{euro(stats.avg)}</dd>
            </div>
            <div>
              <dt>Max</dt>
              <dd>{euro(stats.max)}</dd>
            </div>
            <div>
              <dt>Stations</dt>
              <dd>{int(indices.length)}</dd>
            </div>
          </dl>
        ) : (
          <p class="muted">Aucune station pour cette sélection.</p>
        )}
        {near && (
          <div class="sort" role="group" aria-label="Tri">
            <button type="button" class={sortBy === 'distance' ? 'active' : ''} onClick={() => setBy('distance')}>
              Distance
            </button>
            <button type="button" class={sortBy === 'price' ? 'active' : ''} onClick={() => setBy('price')}>
              Prix
            </button>
            <button type="button" class={sortBy === 'detour' ? 'active' : ''} onClick={() => setBy('detour')}>
              Trajet compris
            </button>
          </div>
        )}
      </header>
      <ol class="rows">
        {rows.slice(0, shown).map((r, k) => {
          const time = t.time[fuelIndex]![r.i]!;
          const stale = !r.rupture && time > 0 && now - time > STALE_MS;
          return (
            <li key={r.i}>
              <button type="button" onClick={() => onPick(r.i)}>
                <span class="rank">{k + 1}</span>
                <span class="who">
                  <b>{BRAND_BY_ID.get(t.brands[t.brand[r.i]!]!)?.label}</b>
                  <span class="muted">
                    {zones.communes[t.commune[r.i]!]?.[1] ?? ''}
                    {sortBy === 'detour' && detours?.byStation.has(r.i)
                      ? ` · ${tripLabel(detours.byStation.get(r.i)!)}`
                      : near && ` · ${r.dist < 10 ? r.dist.toFixed(1).replace('.', ',') : Math.round(r.dist)} km`}
                  </span>
                </span>
                <span class="what">
                  {r.rupture ? <span class="rupture">Rupture</span> : <b>{euro(r.price)}</b>}
                  {!r.rupture && (
                    <span class="small">
                      {fillLabel(fill)}
                      {sortBy === 'detour' ? ' + trajet' : ''} : {fillValue(fill, (sortBy === 'detour' ? detours?.byStation.get(r.i)?.result : undefined) ?? fillResult(fill, r.price))}
                    </span>
                  )}
                  {!r.rupture && time > 0 && <span class={`muted small ${stale ? 'stale' : ''}`}>{ago(time, now).split(' — ')[0]}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {rows.length > shown && (
        <button type="button" class="more-btn" onClick={() => setShown((s) => s + PAGE)}>
          Afficher {Math.min(PAGE, rows.length - shown)} stations de plus ({int(rows.length - shown)} restantes)
        </button>
      )}
    </section>
  );
}
