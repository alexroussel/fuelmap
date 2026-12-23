import type { HistoryFile } from './schema';

/** Prix (millièmes d'euro) en vigueur à partir d'un jour (jours depuis l'epoch). */
export type Point = [day: number, price: number];

export const DAY_MS = 86_400_000;

/** "2026-12-22" (date locale) -> jours depuis l'epoch ; NaN si illisible. */
export const dayOf = (isoDate: string): number => Math.round(Date.parse(`${isoDate.slice(0, 10)}T00:00:00Z`) / DAY_MS);

/** Jour courant dans le calendrier local d'un fuseau. */
export const todayIn = (timeZone: string, now = Date.now()): number => dayOf(new Intl.DateTimeFormat('en-CA', { timeZone }).format(now));

/** Points triés par jour -> tableau plat en écarts (format de HistoryFile). */
export function encodeSeries(points: Point[], from: number): number[] {
  const out: number[] = [];
  let d0 = from;
  let p0 = 0;
  for (const [d, p] of points) {
    out.push(d - d0, p - p0);
    d0 = d;
    p0 = p;
  }
  return out;
}

export function decodeSeries(flat: number[], from: number): Point[] {
  const out: Point[] = [];
  let d = from;
  let p = 0;
  for (let k = 0; k + 1 < flat.length; k += 2) {
    d += flat[k]!;
    p += flat[k + 1]!;
    out.push([d, p]);
  }
  return out;
}

/** Série d'une station pour un carburant ; vide si inconnue. */
export function seriesOf(file: HistoryFile, id: number, fuel: HistoryFile['fuels'][number]): Point[] {
  const flat = file.items[String(id)]?.[String(file.fuels.indexOf(fuel))];
  return flat ? decodeSeries(flat, file.from) : [];
}

/**
 * Restreint une série à [from, to]. Le prix en vigueur avant `from` est reporté au premier jour,
 * pour que la courbe commence au bord ; les répétitions du même prix sont retirées.
 */
export function clipSeries(points: Point[], from: number, to: number): Point[] {
  const out: Point[] = [];
  let before: number | null = null;
  for (const [d, p] of points) {
    if (d > to) break;
    if (d <= from) before = p;
    else {
      if (before !== null) out.push([from, before]);
      before = null;
      if (out[out.length - 1]?.[1] !== p) out.push([d, p]);
    }
  }
  if (before !== null) out.push([from, before]);
  return out;
}

export interface SeriesStats {
  min: number;
  max: number;
  /** Moyenne pondérée par la durée de chaque prix (jours). */
  avg: number;
}

export function seriesStats(points: Point[], to: number): SeriesStats | null {
  if (!points.length) return null;
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let days = 0;
  points.forEach(([d, p], k) => {
    const n = (points[k + 1]?.[0] ?? to + 1) - d;
    min = Math.min(min, p);
    max = Math.max(max, p);
    sum += p * n;
    days += n;
  });
  return { min, max, avg: sum / days };
}

/** Prix en vigueur un jour donné, null avant le premier point. */
export function priceAt(points: Point[], day: number): number | null {
  let price: number | null = null;
  for (const [d, p] of points) {
    if (d > day) break;
    price = p;
  }
  return price;
}
