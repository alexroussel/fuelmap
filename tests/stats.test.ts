import { describe, expect, it } from 'vitest';
import { encodeHistory, type History } from '../pipeline/history/store';
import { buildTrend } from '../pipeline/history/trend';
import { TILE_FUELS } from '../shared/fuels';
import type { Point } from '../shared/history';
import { SCHEMA_VERSION, type StationsFile } from '../shared/schema';
import outlinesJson from '../src/assets/outlines.json';
import { decodeStations } from '../src/data';
import { FRONTIER, borderSide, decodeRing, zoneScale, zoneStats, type Outlines } from '../src/stats/compute';

const outlines = outlinesJson as unknown as Outlines;

/** Stations [zone, lat, lon, gazole en millièmes, rupture]. */
const file = (country: 'FR' | 'ES', rows: [string, number, number, number, number?][]): StationsFile => {
  const zones = [...new Set(rows.map((r) => r[0]))];
  const zeros = rows.map(() => 0);
  return {
    schema: SCHEMA_VERSION, country, generatedAt: '', fuels: [...TILE_FUELS], brands: ['total'], zones,
    id: rows.map((_, i) => i + 1), lat: rows.map((r) => r[1] * 1e5), lon: rows.map((r) => r[2] * 1e5), brand: zeros, zone: rows.map((r) => zones.indexOf(r[0])),
    commune: zeros, flags: zeros, services: zeros, price: TILE_FUELS.map((f) => (f === 'gazole' ? rows.map((r) => r[3]) : zeros)), time: TILE_FUELS.map(() => zeros),
    ruptTemp: rows.map((r) => (r[4] ? 1 << TILE_FUELS.indexOf('gazole') : 0)), ruptDef: zeros,
  };
};
const G = TILE_FUELS.indexOf('gazole');

describe('statistiques par zone (D54)', () => {
  it('moyenne, minimum et nombre, de la moins chère à la plus chère ; ruptures et prix absents exclus', () => {
    const t = decodeStations(file('FR', [['81', 43.6, 2.2, 1900], ['81', 43.6, 2.2, 2000], ['81', 43.6, 2.2, 1000, 1], ['31', 43.6, 1.4, 1850], ['09', 43, 1.6, 0]]));
    const s = zoneStats(t, G, [0, 1, 2, 3, 4]);
    expect(s.map((x) => [x.zone, x.count])).toEqual([['31', 1], ['81', 2]]);
    expect(s[1]!.avg).toBeCloseTo(1.95);
    expect(s[1]!.min).toBeCloseTo(1.9);
    const [lo, hi] = zoneScale(s.slice(0, 1));
    expect(hi - lo).toBeCloseTo(0.02); // une seule zone : échelle minimale
  });
  it('contours : 96 départements, 52 provinces, dans leur pays', () => {
    expect(Object.keys(outlines.FR)).toHaveLength(96);
    expect(Object.keys(outlines.ES)).toHaveLength(52);
    const tarn = outlines.FR['81']!.flatMap(decodeRing);
    expect(Math.min(...tarn.map((p) => p[0]))).toBeGreaterThan(140);
    expect(Math.max(...tarn.map((p) => p[1]))).toBeLessThan(4430);
    for (const c of ['FR', 'ES'] as const) for (const z of FRONTIER[c]) expect(outlines[c][z]).toBeDefined();
  });
  it('frontière : Hendaye et Irun comptent, Toulouse et Pampelune non', () => {
    const fr = decodeStations(file('FR', [['64', 43.36, -1.77, 2000], ['31', 43.6, 1.44, 1000], ['81', 43.6, 2.2, 1000]]));
    const es = decodeStations(file('ES', [['20', 43.34, -1.79, 1600], ['31', 42.81, -1.65, 1000]]));
    const a = borderSide(fr, G, outlines);
    expect(a?.count).toBe(1);
    expect(a?.avg).toBeCloseTo(2);
    // Pampelune est à une trentaine de kilomètres : hors de portée avec 25 km.
    expect(borderSide(es, G, outlines, 25)?.count).toBe(1);
    expect(borderSide(fr, TILE_FUELS.indexOf('gplc'), outlines)).toBeNull();
  });
});

describe('tendance nationale (D54)', () => {
  const series = (pts: Point[]) => TILE_FUELS.map((f) => (f === 'gazole' ? pts : []));
  const build = (rows: Point[][], prices: number[]) => {
    const h: History = { from: 100, to: 104, series: new Map(rows.map((r, i) => [i + 1, series(r)])) };
    const zones = new Map(rows.map((_, i) => [i + 1, '81']));
    return buildTrend(encodeHistory('FR', h, zones), file('FR', prices.map((p) => ['81', 43.6, 2.2, p])))!.avg[G];
  };
  it('moyenne des prix en vigueur chaque jour', () => {
    expect(build([[[100, 1800], [102, 1900]], [[100, 2000]]], [1900, 2000])).toEqual([1900, 1900, 1950, 1950, 1950]);
  });
  it('station qui ne vend plus : ignorée', () => {
    expect(build([[[100, 1800]], [[100, 3000]]], [1800, 0])).toEqual([1800, 1800, 1800, 1800, 1800]);
  });
  it('trop peu de stations connues au début : pas de valeur', () => {
    expect(build([[[100, 1800]], [[103, 2000]]], [1800, 2000])).toEqual([0, 0, 0, 1900, 1900]);
  });
  it('sans historique : rien', () => expect(buildTrend([], file('FR', []))).toBeNull());
});
