import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StationTable } from '../src/data';
import { DEFAULT_TRIP, detours, tripLabel } from '../src/detour';
import type { Fill } from '../src/fill';
import { MAX_ROUTED, loadRoads, parseTable, roadsFor, roundPoint, routeCandidates, tableUrl, type Roads } from '../src/route';

const L: Fill = { by: 'liters', liters: 50, euros: 60 };
const near = { lat: 45.123456, lon: 5.987654 };
const table = (rows: { km: number; price: number; rupt?: boolean }[]) =>
  ({
    country: 'FR',
    id: Int32Array.from(rows, (_, i) => 1000 + i),
    price: [Float64Array.from(rows, (r) => r.price)],
    ruptTemp: Uint8Array.from(rows, (r) => (r.rupt ? 1 : 0)),
    lat: Float64Array.from(rows, (r) => near.lat + r.km / 111.195),
    lon: Float64Array.from(rows, () => near.lon),
  }) as unknown as StationTable;
const roads = (legs: [number, [number, number] | null][]): Roads => ({ country: 'FR', from: near, legs: new Map(legs.map(([id, l]) => [id, l && { km: l[0], min: l[1] }])) });

afterEach(() => vi.unstubAllGlobals());

describe('distances par la route (D56)', () => {
  it('position arrondie dans la demande', () => {
    const url = tableUrl(table([{ km: 1, price: 1.8 }]), near, [0]);
    expect(url).toContain('/driving/5.988,45.123;5.98765,');
    expect(url).not.toContain('45.1234');
  });
  it('même demande pour deux positions de la même case, quel que soit leur ordre de distance', () => {
    const t = { ...table([{ km: 1, price: 1.8 }, { km: -1, price: 1.7 }]), id: Int32Array.of(9, 4) } as StationTable;
    const url = (p: typeof near) => tableUrl(t, roundPoint(p), routeCandidates(t, 0, [0, 1], roundPoint(p)));
    const [a, b] = [{ lat: 45.1226, lon: near.lon }, { lat: 45.1234, lon: near.lon }];
    expect(url(a)).toBe(url(b));
    expect(routeCandidates(t, 0, [0, 1], roundPoint(a))).toEqual([1, 0]); // ordre des identifiants
  });
  it('stations : ruptures exclues, plafond avec les plus proches et les moins chères', () => {
    expect(routeCandidates(table([{ km: 2, price: 1.8 }, { km: 1, price: 1.9 }, { km: 1, price: 1, rupt: true }, { km: 1, price: NaN }]), 0, [0, 1, 2, 3], near)).toEqual([0, 1]);
    const many = table(Array.from({ length: 200 }, (_, i) => ({ km: 1 + i / 10, price: i === 199 ? 1.5 : 1.8 })));
    const c = routeCandidates(many, 0, Array.from({ length: 200 }, (_, i) => i), near);
    expect(c).toHaveLength(MAX_ROUTED);
    expect(new Set(c).size).toBe(MAX_ROUTED);
    expect([c.includes(0), c.includes(199)]).toEqual([true, true]);
  });
  it('réponse : trajets, station inaccessible, réponse refusée', () => {
    expect(parseTable({ code: 'Ok', distances: [[0, 8300, null]], durations: [[0, 720, null]] }, 2)).toEqual([{ km: 8.3, min: 12 }, null]);
    expect(() => parseTable({ code: 'TooBig' }, 1)).toThrow();
    expect(() => parseTable({ code: 'Ok', distances: [[0]], durations: [[0]] }, 1)).toThrow();
  });
  it('trajets réutilisés seulement au même endroit et pour toutes les stations', () => {
    const t = table([{ km: 1, price: 1.8 }, { km: 2, price: 1.7 }]);
    const r = roads([[1000, [1, 2]], [1001, [3, 4]]]);
    expect(roadsFor(r, t, near, [0, 1])).toBe(r);
    expect(roadsFor(r, t, { ...near, lat: near.lat + 0.01 }, [0, 1])).toBeNull();
    expect(roadsFor(roads([[1000, [1, 2]]]), t, near, [0, 1])).toBeNull();
    expect(roadsFor(r, { ...t, country: 'ES' }, near, [0, 1])).toBeNull();
  });
  it('la route peut changer la plus proche et la plus rentable ; sans trajet connu, jamais choisie', () => {
    const t = table([{ km: 1, price: 1.8 }, { km: 2, price: 1.79 }, { km: 3, price: 1.5 }]);
    const d = detours(t, 0, [0, 1, 2], near, L, { ...DEFAULT_TRIP, back: true }, roads([[1000, [9, 15]], [1001, [2.5, 5]], [1002, null]]))!;
    expect([d.nearest.i, d.best.i, d.road]).toEqual([1, 1, true]);
    expect([d.best.km, d.best.min]).toEqual([5, 10]);
    expect(d.byStation.get(2)!.min).toBeNull();
    expect(tripLabel(d.best)).toBe('5,0 km, 10 min');
    expect(tripLabel(d.byStation.get(2)!)).toMatch(/^≈ /);
  });
  it('panne : message lisible', async () => {
    const t = table([{ km: 1, price: 1.8 }]);
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
    await expect(loadRoads(t, near, [0])).rejects.toThrow('service injoignable');
    vi.stubGlobal('fetch', async () => new Response('', { status: 429 }));
    await expect(loadRoads(t, near, [0])).rejects.toThrow('trop de demandes');
  });
});
