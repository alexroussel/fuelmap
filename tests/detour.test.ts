import { describe, expect, it } from 'vitest';
import type { StationTable } from '../src/data';
import { DEFAULT_TRIP, ROAD_FACTOR, detourText, detours, kmLabel, tripResult } from '../src/detour';
import type { Fill } from '../src/fill';

const L: Fill = { by: 'liters', liters: 50, euros: 60 };
const E: Fill = { ...L, by: 'euros' };
const near = { lat: 45, lon: 5 };
/** Stations plein nord, à `km` à vol d'oiseau. */
const table = (rows: { km: number; price: number; rupt?: boolean }[]) =>
  ({
    price: [Float64Array.from(rows, (r) => r.price)],
    ruptTemp: Uint8Array.from(rows, (r) => (r.rupt ? 1 : 0)),
    lat: Float64Array.from(rows, (r) => 45 + (r.km / 6371) * (180 / Math.PI)),
    lon: Float64Array.from(rows, () => 5),
  }) as unknown as StationTable;
const run = (rows: Parameters<typeof table>[0], f = L, trip = DEFAULT_TRIP) => detours(table(rows), 0, rows.map((_, i) => i), near, f, trip);

describe('rentabilité du détour (D55)', () => {
  it('volume : le trajet est racheté au prix de la station', () => {
    expect(tripResult(L, 2, 0, 6)).toBe(100);
    expect(tripResult(L, 2, 50, 6)).toBe(106); // 3 L brûlés
  });
  it('montant : le trajet est retiré des litres', () => {
    expect(tripResult(E, 2, 50, 6)).toBe(27);
  });
  it('petit écart lointain non rentable, grand écart rentable', () => {
    const far = run([{ km: 1, price: 1.8 }, { km: 20, price: 1.79 }])!;
    expect(far.best.i).toBe(0);
    expect(far.byStation.get(1)!.gain).toBeLessThan(0);
    const worth = run([{ km: 1, price: 1.8 }, { km: 5, price: 1.7 }])!;
    expect([worth.nearest.i, worth.best.i]).toEqual([0, 1]);
    expect(worth.best.gain).toBeCloseTo(worth.nearest.result - worth.best.result);
  });
  it('le retour double la distance et peut changer la réponse', () => {
    const rows = [{ km: 0, price: 1.8 }, { km: 10, price: 1.76 }];
    const one = run(rows)!;
    const two = run(rows, L, { ...DEFAULT_TRIP, back: true })!;
    expect(one.byStation.get(1)!.km).toBeCloseTo(10 * ROAD_FACTOR);
    expect(two.byStation.get(1)!.km).toBeCloseTo(20 * ROAD_FACTOR);
    expect([one.best.i, two.best.i]).toEqual([1, 0]);
  });
  it('montant : plus de litres = mieux', () => {
    const d = run([{ km: 1, price: 2 }, { km: 3, price: 1.6 }], E)!;
    expect(d.best.i).toBe(1);
    expect(d.best.gain).toBeGreaterThan(0);
  });
  it('ruptures et prix absents ignorés, égalité à la plus proche', () => {
    expect(run([{ km: 1, price: NaN }, { km: 2, price: 1.5, rupt: true }])).toBeNull();
    const d = run([{ km: 1, price: 1.5, rupt: true }, { km: 3, price: 1.8 }, { km: 3, price: 1.8 }])!;
    expect([d.nearest.i, d.best.i, d.byStation.size]).toEqual([1, 1, 2]);
  });
  it('libellés', () => {
    expect(detourText(L, 2.1)).toBe("2,10 € de moins qu'à la plus proche");
    expect(detourText(L, -2.1)).toBe("2,10 € de plus qu'à la plus proche");
    expect(detourText(E, 1.5)).toBe("1,50 L de plus qu'à la plus proche");
    expect(detourText(L, 0)).toBe('comme à la plus proche');
    expect([0.84, 9.97, 12.4].map(kmLabel)).toEqual(['0,8 km', '10 km', '12 km']);
  });
});
