// Statistiques par département / province et comparaison à la frontière (D54).
import type { CountryCode } from '../../shared/schema';
import type { StationTable } from '../data';
import { distanceKm, percentile } from '../filter';

/** Contours : pays -> zone -> anneaux à plat [x, y, dx, dy…] en centièmes de degré (tools/outlines.mjs). */
export type Outlines = Record<CountryCode, Record<string, number[][]>>;

/** Anneau en coordonnées absolues [lon, lat], en centièmes de degré. */
export function decodeRing(flat: number[]): [number, number][] {
  const out: [number, number][] = [];
  let x = 0;
  let y = 0;
  for (let k = 0; k + 1 < flat.length; k += 2) {
    x += flat[k]!;
    y += flat[k + 1]!;
    out.push([x, y]);
  }
  return out;
}

export interface ZoneStat {
  zone: string;
  avg: number;
  min: number;
  count: number;
}

const priced = (t: StationTable, fi: number, i: number) => !Number.isNaN(t.price[fi]![i]!) && !(t.ruptTemp[i]! & (1 << fi));

/** Prix moyen par zone, de la moins chère à la plus chère ; les zones sans prix sont absentes. */
export function zoneStats(t: StationTable, fi: number, indices: ArrayLike<number>): ZoneStat[] {
  const acc = new Map<number, { sum: number; min: number; count: number }>();
  for (let k = 0; k < indices.length; k++) {
    const i = indices[k]!;
    if (!priced(t, fi, i)) continue;
    const p = t.price[fi]![i]!;
    const a = acc.get(t.zone[i]!);
    if (!a) acc.set(t.zone[i]!, { sum: p, min: p, count: 1 });
    else {
      a.sum += p;
      a.min = Math.min(a.min, p);
      a.count++;
    }
  }
  return [...acc].map(([z, a]) => ({ zone: t.zones[z]!, avg: a.sum / a.count, min: a.min, count: a.count })).sort((a, b) => a.avg - b.avg || a.zone.localeCompare(b.zone));
}

/** Échelle de couleur : percentiles 5 et 95 des moyennes, comme sur la carte (D15). */
export function zoneScale(stats: ZoneStat[]): [number, number] {
  const v = stats.map((s) => s.avg);
  const [lo, hi] = [percentile(v, 0.05), percentile(v, 0.95)];
  return hi - lo < 0.005 ? [lo - 0.01, hi + 0.01] : [lo, hi];
}

/** Départements et provinces qui touchent la frontière. */
export const FRONTIER: Record<CountryCode, string[]> = { FR: ['64', '65', '31', '09', '66'], ES: ['20', '31', '22', '25', '17'] };
export const BORDER_KM = 30;

export interface BorderSide {
  avg: number;
  count: number;
}

/** Prix moyen des stations à moins de `km` de l'autre pays ; null si aucune n'a de prix. */
export function borderSide(t: StationTable, fi: number, outlines: Outlines, km = BORDER_KM): BorderSide | null {
  const other: CountryCode = t.country === 'FR' ? 'ES' : 'FR';
  const points = FRONTIER[other].flatMap((z) => (outlines[other][z] ?? []).flatMap(decodeRing));
  const mine = new Set(FRONTIER[t.country].map((z) => t.zones.indexOf(z)));
  let sum = 0;
  let count = 0;
  for (let i = 0; i < t.n; i++) {
    if (!mine.has(t.zone[i]!) || !priced(t, fi, i)) continue;
    if (!points.some(([x, y]) => Math.abs(y / 100 - t.lat[i]!) < km / 100 && distanceKm(t.lat[i]!, t.lon[i]!, y / 100, x / 100) <= km)) continue;
    sum += t.price[fi]![i]!;
    count++;
  }
  return count ? { avg: sum / count, count } : null;
}
