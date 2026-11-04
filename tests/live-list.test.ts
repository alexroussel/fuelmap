import { describe, expect, it } from 'vitest';
import { TILE_FUELS } from '../shared/fuels';
import { SCHEMA_VERSION, type StationsFile } from '../shared/schema';
import { decodeStations } from '../src/data';
import { sortStations } from '../src/list/ListView';
import { applyOdsRecords, countInBounds } from '../src/live';

const file = (): StationsFile => ({
  schema: SCHEMA_VERSION,
  country: 'FR',
  generatedAt: '2026-11-03T20:00:00Z',
  fuels: [...TILE_FUELS],
  brands: ['total'],
  zones: ['38'],
  id: [1, 2, 3],
  lat: [4518000, 4519000, 4530000],
  lon: [572000, 573000, 580000],
  brand: [0, 0, 0],
  zone: [0, 0, 0],
  commune: [0, 0, 0],
  flags: [0, 0, 0],
  services: [0, 0, 0],
  price: [[2100, 2050, 0], ...Array.from({ length: 5 }, () => [0, 0, 0])],
  time: TILE_FUELS.map(() => [0, 0, 0]),
  ruptTemp: [0, 0, 1],
  ruptDef: [0, 0, 0],
});

describe('applyOdsRecords (rafraîchissement en direct)', () => {
  it('met à jour prix, heures et ruptures, compte les stations modifiées', () => {
    const t = decodeStations(file());
    const changed = applyOdsRecords(t, [
      { id: 1, geom: { lat: 45.18, lon: 5.72 }, gazole_prix: 2.1, gazole_maj: '2026-11-04T08:00:00+00:00' }, // inchangé
      { id: 2, geom: { lat: 45.19, lon: 5.73 }, gazole_prix: 1.999, gazole_maj: '2026-11-04T09:30:00+00:00' },
      { id: 3, geom: { lat: 45.3, lon: 5.8 }, gazole_prix: 2.2, gazole_maj: '2026-11-04T10:00:00+00:00' }, // fin de rupture
      { id: 999, geom: { lat: 45, lon: 5 }, gazole_prix: 1.5 }, // station inconnue : ignorée
    ]);
    expect(changed).toBe(2);
    expect(t.price[0]![1]).toBeCloseTo(1.999);
    expect(t.time[0]![1]).toBe(Date.parse('2026-11-04T08:30:00Z')); // heure de Paris
    expect(t.ruptTemp[2]).toBe(0);
    expect(t.price[0]![2]).toBeCloseTo(2.2);
  });
});

describe('countInBounds', () => {
  it('compte les stations dans une emprise', () => {
    const t = decodeStations(file());
    expect(countInBounds(t, [5.7, 45.1, 5.75, 45.2])).toBe(2);
  });
});

describe('sortStations (liste)', () => {
  it('par prix, ruptures en fin de liste', () => {
    const t = decodeStations(file());
    expect(sortStations(t, Int32Array.from([0, 1, 2]), 0, 'price', null).map((r) => t.id[r.i])).toEqual([2, 1, 3]);
  });
  it('par distance en mode « Autour de moi »', () => {
    const t = decodeStations(file());
    const rows = sortStations(t, Int32Array.from([0, 1, 2]), 0, 'distance', { lat: 45.3, lon: 5.8 });
    expect(rows.map((r) => t.id[r.i])).toEqual([3, 2, 1]);
    expect(rows[0]!.dist).toBeCloseTo(0, 3);
  });
});
