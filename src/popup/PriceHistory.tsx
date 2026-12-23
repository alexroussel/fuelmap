import { useEffect, useState } from 'preact/hooks';
import { FUELS, type FuelCode } from '../../shared/fuels';
import { DAY_MS, clipSeries, priceAt, seriesOf, seriesStats, todayIn, type Point } from '../../shared/history';
import type { CountryCode, HistoryFile } from '../../shared/schema';
import { loadHistory } from '../details';
import { euro } from '../format';

interface Props {
  country: CountryCode;
  zone: string;
  id: number;
  fuel: FuelCode;
  /** Prix actuel (€/L), NaN en rupture ou non vendu : prolonge la courbe jusqu'à aujourd'hui. */
  price: number;
}

const PERIODS = [
  [30, '30 jours'],
  [90, '3 mois'],
  [365, '1 an'],
] as const;

const W = 300;
const H = 130;
const PAD = { top: 8, right: 8, bottom: 18, left: 36 };

const fmtDay = (day: number, opts: Intl.DateTimeFormatOptions) => new Date(day * DAY_MS).toLocaleDateString('fr-FR', { ...opts, timeZone: 'UTC' });
const short = (day: number) => fmtDay(day, { day: 'numeric', month: 'short' });
const long = (day: number) => fmtDay(day, { day: 'numeric', month: 'long', year: 'numeric' });

/** Graduations rondes (en millièmes d'euro) couvrant [min, max], 2 à 5 valeurs. */
export function priceTicks(min: number, max: number): number[] {
  const step = [5, 10, 20, 50, 100, 200, 500, 1000].find((s) => Math.ceil(max / s) - Math.floor(min / s) <= 4) ?? 2000;
  const lo = Math.floor(min / step) * step;
  const hi = Math.max(Math.ceil(max / step) * step, lo + step);
  const out: number[] = [];
  for (let v = lo; v <= hi; v += step) out.push(v);
  return out;
}

/** Section dépliable de la popup : le fichier du département n'est chargé qu'à l'ouverture. */
export function PriceHistory(props: Props) {
  const { country, zone } = props;
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<HistoryFile | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open || file) return;
    let alive = true;
    setFailed(false);
    loadHistory(country, zone)
      .then((f) => alive && setFile(f))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [open, country, zone]);

  return (
    <details class="more" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Historique des prix</summary>
      {open && (file ? <Chart {...props} file={file} /> : <p class="muted small">{failed ? 'Historique indisponible pour le moment.' : 'Chargement…'}</p>)}
    </details>
  );
}

function Chart({ file, country, id, fuel, price }: Props & { file: HistoryFile }) {
  const [period, setPeriod] = useState<number>(90);
  const [hover, setHover] = useState<number | null>(null);

  const today = todayIn(country === 'ES' ? 'Europe/Madrid' : 'Europe/Paris');
  const known = !Number.isNaN(price);
  // L'historique s'arrête hier : le prix affiché dans la popup donne le point du jour.
  const all: Point[] = seriesOf(file, id, fuel).filter(([d]) => d < today);
  if (known) all.push([today, Math.round(price * 1000)]);
  const to = known ? today : file.to;
  const from = Math.max(to - period, file.from);
  const points = clipSeries(all, from, to);
  const stats = seriesStats(points, to);
  const label = FUELS[fuel].label;

  // Le seul prix du jour ne fait pas un historique.
  if (!stats || points[0]![0] >= to) return <p class="muted small">Pas d'historique pour le {label} dans cette station.</p>;

  const ticks = priceTicks(stats.min, stats.max);
  const lo = ticks[0]!;
  const hi = ticks[ticks.length - 1]!;
  const x = (d: number) => PAD.left + ((d - from) / (to - from)) * (W - PAD.left - PAD.right);
  const y = (p: number) => H - PAD.bottom - ((p - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);
  // En escalier : un prix reste valable jusqu'au changement suivant.
  const path = points.map(([d, p], k) => (k ? `H${x(d).toFixed(1)}V${y(p).toFixed(1)}` : `M${x(d).toFixed(1)} ${y(p).toFixed(1)}`)).join('') + `H${x(to).toFixed(1)}`;

  const day = hover === null ? null : Math.min(Math.max(hover, points[0]![0]), to);
  const at = day === null ? null : priceAt(points, day);
  const move = (e: PointerEvent) => {
    const r = (e.currentTarget as Element).getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.round(from + ((px - PAD.left) / (W - PAD.left - PAD.right)) * (to - from)));
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation(); // sinon la carte se déplace
    setHover(Math.min(Math.max((day ?? to) + step, points[0]![0]), to));
  };
  const cents = (points[points.length - 1]![1] - stats.avg) / 10;
  const trend = Math.abs(cents) < 0.5 ? 'dans la moyenne' : `${Math.abs(cents).toFixed(1).replace('.', ',')} centimes ${cents < 0 ? 'sous' : 'au-dessus de'} la moyenne`;

  return (
    <div class="history">
      <div class="history-periods" role="group" aria-label="Période">
        {PERIODS.map(([n, text]) => (
          <button type="button" key={n} class={period === n ? 'active' : ''} aria-pressed={period === n} onClick={() => setPeriod(n)}>
            {text}
          </button>
        ))}
      </div>
      <p class="history-readout" aria-live="polite">
        {day !== null && at !== null ? (
          <>
            {long(day)} : <b>{euro(at / 1000)}</b>
          </>
        ) : (
          <>
            {label} : <b>{trend}</b>
          </>
        )}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        tabIndex={0}
        aria-label={`${label}, du ${long(from)} au ${long(to)} : minimum ${euro(stats.min / 1000)}, moyenne ${euro(stats.avg / 1000)}, maximum ${euro(stats.max / 1000)}. Flèches gauche et droite pour lire le prix jour par jour.`}
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => setHover(null)}
        onKeyDown={key}
        onBlur={() => setHover(null)}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line class="grid" x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} />
            <text x={PAD.left - 5} y={y(v) + 3} text-anchor="end">
              {(v / 1000).toFixed(ticks[1]! - ticks[0]! < 10 ? 3 : 2).replace('.', ',')}
            </text>
          </g>
        ))}
        <text x={PAD.left} y={H - 4}>
          {short(from)}
        </text>
        <text x={x((from + to) / 2)} y={H - 4} text-anchor="middle">
          {short(Math.round((from + to) / 2))}
        </text>
        <text x={W - PAD.right} y={H - 4} text-anchor="end">
          {to === today ? "aujourd'hui" : short(to)}
        </text>
        <path class="line" d={path} />
        {day !== null && at !== null && (
          <>
            <line class="cross" x1={x(day)} x2={x(day)} y1={PAD.top} y2={H - PAD.bottom} />
            <circle cx={x(day)} cy={y(at)} r={4} />
          </>
        )}
      </svg>
      <dl class="history-stats">
        {(
          [
            ['Min', stats.min],
            ['Moyenne', stats.avg],
            ['Max', stats.max],
          ] as const
        ).map(([name, v]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{euro(v / 1000)}</dd>
          </div>
        ))}
      </dl>
      {from > to - period && <p class="muted small">Historique disponible depuis le {long(from)}.</p>}
    </div>
  );
}
