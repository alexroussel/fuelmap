import { useEffect, useMemo, useState } from 'preact/hooks';
import { FUELS, type FuelCode } from '../../shared/fuels';
import { todayIn, type Point } from '../../shared/history';
import type { CountryCode, TrendFile, ZonesFile } from '../../shared/schema';
import type { StationTable } from '../data';
import { loadTrend } from '../details';
import { fillGain, fillLabel, fillValue, type Fill } from '../fill';
import { priceStats } from '../filter';
import { euro, int } from '../format';
import { RAMP_CSS } from '../map/layers';
import { PriceChart } from '../PriceChart';
import { BORDER_KM, borderSide, zoneScale, zoneStats, type Outlines } from './compute';
import { Choropleth } from './Choropleth';

interface Props {
  table: StationTable;
  zones: ZonesFile;
  /** Stations du pays entier retenues par les marques et les filtres. */
  indices: Int32Array;
  fuel: FuelCode;
  fill: Fill;
  /** Des marques ou des filtres restreignent les stations. */
  filtered: boolean;
  /** Tableaux des deux pays, pour la frontière ; absents pendant leur chargement. */
  tables: Partial<Record<CountryCode, StationTable>>;
  /** Prix espagnols encore anciens : la comparaison attend. */
  borderReady: boolean;
  onOpenZone: (zone: string) => void;
}

const ROWS = 10;
const NAMES: Record<CountryCode, { one: string; many: string; country: string }> = {
  FR: { one: 'département', many: 'départements', country: 'France' },
  ES: { one: 'province', many: 'provinces', country: 'Espagne' },
};

/** "+3,2 c" / "−3,2 c" : écart en centimes. */
const cents = (d: number) => `${d < 0 ? '−' : '+'}${Math.abs(d * 100).toFixed(1).replace('.', ',')} c`;

/** "1er" département, "1re" province, "2e"… */
const rankOf = (n: number, c: CountryCode) => `${n}${n > 1 ? 'e' : c === 'FR' ? 'er' : 're'}`;

/** Contours chargés à la première ouverture. */
let outlinesOnce: Promise<Outlines> | null = null;
const loadOutlines = () => {
  outlinesOnce ??= import('../assets/outlines.json').then((m) => m.default as unknown as Outlines);
  outlinesOnce.catch(() => (outlinesOnce = null));
  return outlinesOnce;
};

export function StatsView({ table: t, zones, indices, fuel, fill, filtered, tables, borderReady, onOpenZone }: Props) {
  const country = t.country;
  const names = NAMES[country];
  const fi = t.fuels.indexOf(fuel);
  const label = FUELS[fuel].label;
  const [outlines, setOutlines] = useState<Outlines | null>(null);
  const [failed, setFailed] = useState(false);
  const [trend, setTrend] = useState<TrendFile | 'none' | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [dear, setDear] = useState(false);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let alive = true;
    loadOutlines().then((o) => alive && setOutlines(o)).catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    let alive = true;
    setTrend(null);
    loadTrend(country).then((x) => alive && setTrend(x)).catch(() => alive && setTrend('none'));
    return () => {
      alive = false;
    };
  }, [country]);

  const list = useMemo(() => zoneStats(t, fi, indices), [t, fi, indices]);
  const byZone = useMemo(() => new Map(list.map((s) => [s.zone, s])), [list]);
  const nameOf = useMemo(() => new Map(zones.deps.map((d) => [d[0], d[1]])), [zones]);
  const nation = useMemo(() => priceStats(t, fi, indices), [t, fi, indices]);
  // La tendance porte sur toutes les stations : son point du jour aussi.
  const everyone = useMemo(() => priceStats(t, fi, Int32Array.from({ length: t.n }, (_, i) => i)), [t, fi]);
  const border = useMemo(() => {
    const { FR, ES } = tables;
    if (!outlines || !FR || !ES) return null;
    return { FR: borderSide(FR, FR.fuels.indexOf(fuel), outlines), ES: borderSide(ES, ES.fuels.indexOf(fuel), outlines) };
  }, [outlines, tables.FR, tables.ES, fuel]);

  if (!nation) return <section class="list-view stats" aria-label="Statistiques"><p class="muted">Aucun prix pour cette sélection.</p></section>;

  const scale = zoneScale(list);
  const sel = selected ? byZone.get(selected) : undefined;
  const rows = dear ? [...list].reverse() : list;

  const today = todayIn(country === 'ES' ? 'Europe/Madrid' : 'Europe/Paris');
  const days: Point[] = [];
  if (trend && trend !== 'none') {
    trend.avg[trend.fuels.indexOf(fuel)]?.forEach((p, d) => p > 0 && trend.from + d < today && days.push([trend.from + d, p]));
    if (everyone && days.length) days.push([today, everyone.avg * 1000]);
  }

  return (
    <section class="list-view stats" aria-label="Statistiques">
      <h2>
        {label} · {names.country}
      </h2>
      <p class="muted small">
        Prix moyen {euro(nation.avg)} dans {int(nation.count)} stations{filtered ? ', marques et filtres choisis appliqués' : ''}.
      </p>

      <h3>Prix moyen par {names.one}</h3>
      <p class="stats-readout" aria-live="polite">
        {selected ? (
          <>
            <b>{nameOf.get(selected) ?? selected}</b>
            {sel ? ` : ${euro(sel.avg)} (${cents(sel.avg - nation.avg)}) · ${rankOf(list.indexOf(sel) + 1, country)} sur ${list.length} · ${int(sel.count)} station${sel.count > 1 ? 's' : ''} ` : ' : aucun prix '}
            <button type="button" class="link" onClick={() => onOpenZone(selected)}>
              Voir sur la carte
            </button>
          </>
        ) : (
          <span class="muted">Survolez ou touchez {country === 'FR' ? 'un' : 'une'} {names.one} pour lire son prix.</span>
        )}
      </p>
      {outlines ? (
        <Choropleth country={country} outlines={outlines} stats={byZone} scale={scale} selected={selected} onSelect={setSelected} label={`Carte du prix moyen du ${label} par ${names.one}`} />
      ) : (
        <p class="muted">{failed ? 'Carte indisponible.' : 'Chargement de la carte…'}</p>
      )}
      <div class="stats-legend small">
        <span>{euro(scale[0])}</span>
        <i style={{ background: RAMP_CSS }} />
        <span>{euro(scale[1])}</span>
        <i class="none" />
        <span>aucun prix</span>
      </div>

      <h3>À la frontière</h3>
      {border?.FR && border.ES && borderReady ? (
        <>
          <dl class="border-cards">
            {(['FR', 'ES'] as const).map((c) => (
              <div key={c}>
                <dt>{NAMES[c].country}</dt>
                <dd>{euro(border[c]!.avg)}</dd>
                <dd class="muted small">{int(border[c]!.count)} stations</dd>
              </div>
            ))}
            <div>
              <dt>Pour {fillLabel(fill)}, en Espagne</dt>
              <dd class={border.ES.avg <= border.FR.avg ? 'good' : 'bad'}>
                {fillValue(fill, Math.abs(fillGain(fill, border.ES.avg, border.FR.avg)))} de {(border.ES.avg <= border.FR.avg) === (fill.by === 'liters') ? 'moins' : 'plus'}
              </dd>
              <dd class="muted small">trajet non compté</dd>
            </div>
          </dl>
          <p class="muted small">Stations à moins de {BORDER_KM} km de l'autre pays, toutes marques.</p>
        </>
      ) : (
        <p class="muted small">{border && borderReady ? `Pas de ${label} vendu des deux côtés de la frontière.` : 'Chargement des prix des deux pays…'}</p>
      )}

      <h3>Tendance nationale</h3>
      {trend === null ? (
        <p class="muted small">Chargement…</p>
      ) : (
        <PriceChart
          key={`${country}/${fuel}`}
          all={days}
          start={days[0]?.[0] ?? today}
          to={today}
          today={today}
          label={label}
          empty="Pas encore d'historique national pour ce carburant."
          width={mobileWidth() ? 340 : 620}
          height={mobileWidth() ? 170 : 210}
        />
      )}
      {filtered && <p class="muted small">La tendance porte sur toutes les stations, sans tenir compte des marques ni des filtres.</p>}

      <div class="list-head">
        <h3>Classement des {names.many}</h3>
        <div class="sort" role="group" aria-label="Ordre du classement">
          <button type="button" class={dear ? '' : 'active'} aria-pressed={!dear} onClick={() => setDear(false)}>
            Moins chers
          </button>
          <button type="button" class={dear ? 'active' : ''} aria-pressed={dear} onClick={() => setDear(true)}>
            Plus chers
          </button>
        </div>
      </div>
      <ol class="rows">
        {(all ? rows : rows.slice(0, ROWS)).map((s, k) => (
          <li key={s.zone}>
            <button type="button" onClick={() => onOpenZone(s.zone)} title="Voir sur la carte">
              <span class="rank">{dear ? list.length - k : k + 1}</span>
              <span class="who">
                <b>{nameOf.get(s.zone) ?? s.zone}</b>
                <span class="muted small">
                  {int(s.count)} station{s.count > 1 ? 's' : ''} · dès {euro(s.min)}
                </span>
              </span>
              <span class="what">
                <b>{euro(s.avg)}</b>
                <span class="muted small">{cents(s.avg - nation.avg)}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      {rows.length > ROWS && (
        <button type="button" class="more-btn" onClick={() => setAll(!all)}>
          {all ? 'Réduire le classement' : `Afficher les ${rows.length} ${names.many}`}
        </button>
      )}
    </section>
  );
}

const mobileWidth = () => matchMedia('(max-width: 767px)').matches;
