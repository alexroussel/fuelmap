import { describe, expect, it } from 'vitest';
import { TILE_FUELS } from '../shared/fuels';
import { SCHEMA_VERSION, type StationsFile, type ZonesFile } from '../shared/schema';
import { decodeStations } from '../src/data';
import { bounds, cheapest, distanceKm, filterStations, percentile, priceStats, searchZones, zoneCandidates } from '../src/filter';
import { DEFAULT_SELECTION, type Selection } from '../src/state';

// 5 stations : 2 en Isère (Grenoble), 1 dans l'Ain, 1 à Paris, 1 en Isère sans gazole.
// Colonnes carburant : gazole = index 0, sp95 = index 1.
const file: StationsFile = {
  schema: SCHEMA_VERSION,
  country: 'FR',
  generatedAt: '2026-11-03T20:00:00Z',
  fuels: [...TILE_FUELS],
  brands: ['carrefour', 'elan', 'total', 'total-access'],
  zones: ['01', '38', '75'],
  id: [1, 2, 3, 4, 5],
  lat: [4518000, 4519000, 4620000, 4886000, 4517000],
  lon: [572000, 573000, 522000, 235000, 575000],
  brand: [2, 3, 1, 0, 2],
  zone: [1, 1, 0, 2, 1],
  commune: [0, 0, 1, 2, 0],
  flags: [0, 0, 0, 0, 0],
  services: [0, 0, 0, 0, 0],
  price: [
    [2100, 2050, 0, 2300, 0],
    [0, 1990, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
  ],
  time: TILE_FUELS.map(() => [0, 0, 0, 0, 0]),
  ruptTemp: [0, 0, 1, 0, 0], // station 3 : gazole en rupture temporaire
  ruptDef: [0, 0, 0, 0, 1], // station 5 : ne vend pas de gazole
};
const zones: ZonesFile = {
  schema: SCHEMA_VERSION,
  country: 'FR',
  regions: [
    ['84', 'Auvergne-Rhône-Alpes'],
    ['11', 'Île-de-France'],
  ],
  deps: [
    ['01', 'Ain', '84'],
    ['38', 'Isère', '84'],
    ['75', 'Paris', '11'],
  ],
  communes: [
    ['38185', 'Grenoble', '38', 4518000, 572000],
    ['01053', 'Bourg-en-Bresse', '01', 4620000, 522000],
    ['75056', 'Paris', '75', 4886000, 235000],
  ],
};
const t = decodeStations(file);
const ids = (sel: Partial<Selection>) => Array.from(filterStations(t, zones, { ...DEFAULT_SELECTION, ...sel }).indices, (i) => t.id[i]);

describe('filterStations', () => {
  it('par défaut : toutes les marques, gazole vendu (rupture temporaire comprise)', () => {
    expect(ids({})).toEqual([1, 2, 3, 4]);
  });
  it('groupe TotalEnergies', () => {
    expect(ids({ brands: ['total', 'total-access', 'elan', 'as24'] })).toEqual([1, 2, 3]);
  });
  it('toutes les marques', () => {
    expect(ids({ brands: 'all' })).toEqual([1, 2, 3, 4]);
  });
  it('rupture définitive = ne vend pas', () => {
    expect(ids({ brands: 'all' })).not.toContain(5);
  });
  it('autre carburant', () => {
    expect(ids({ brands: 'all', fuel: 'sp95' })).toEqual([2]);
  });
  it('région, département, ville', () => {
    expect(ids({ brands: 'all', mode: 'region', zone: '84' })).toEqual([1, 2, 3]);
    expect(ids({ brands: 'all', mode: 'region', zone: '11' })).toEqual([4]);
    expect(ids({ brands: 'all', mode: 'dep', zone: '01' })).toEqual([3]);
    expect(ids({ brands: 'all', mode: 'city', zone: '38185' })).toEqual([1, 2]);
  });
  it('zone non encore choisie : tout le pays', () => {
    expect(ids({ brands: 'all', mode: 'dep', zone: null })).toEqual([1, 2, 3, 4]);
  });
  it('autour de moi : rayon en km', () => {
    expect(ids({ brands: 'all', mode: 'near', near: { lat: 45.18, lon: 5.72 }, radiusKm: 2 })).toEqual([1, 2]);
    expect(ids({ brands: 'all', mode: 'near', near: null })).toEqual([]);
  });
  it('compte les marques de la zone, tous carburants', () => {
    const f = filterStations(t, zones, { ...DEFAULT_SELECTION, mode: 'dep', zone: '38' });
    expect(Object.fromEntries(f.brandCounts)).toEqual({ total: 2, 'total-access': 1 });
  });
});

describe('priceStats', () => {
  it('exclut les ruptures et calcule min / moyenne / max', () => {
    const s = priceStats(t, 0, [0, 1, 2, 3])!;
    expect(s.count).toBe(3);
    expect(s.min).toBeCloseTo(2.05);
    expect(s.max).toBeCloseTo(2.3);
    expect(s.avg).toBeCloseTo(2.15);
    expect(s.lo).toBeGreaterThanOrEqual(s.min);
    expect(s.hi).toBeLessThanOrEqual(s.max);
  });
  it('élargit une échelle trop étroite', () => {
    const s = priceStats(t, 1, [1])!;
    expect(s.hi - s.lo).toBeCloseTo(0.02);
  });
  it('null si aucun prix', () => {
    expect(priceStats(t, 2, [0, 1])).toBeNull();
  });
});

describe('outils', () => {
  it('percentile', () => {
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(percentile([1, 2], 0.25)).toBe(1.25);
  });
  it('distanceKm Paris–Grenoble ≈ 480 km', () => {
    expect(distanceKm(48.8566, 2.3522, 45.1885, 5.7245)).toBeCloseTo(480, -1);
  });
  it('bounds', () => {
    expect(bounds(t, [0, 3])).toEqual([2.35, 45.18, 5.72, 48.86]);
    expect(bounds(t, [])).toBeNull();
  });
});

describe('autocomplétion', () => {
  const deps = zoneCandidates(t, zones, 'dep');
  const cities = zoneCandidates(t, zones, 'city');
  it('par code de département', () => {
    expect(searchZones(deps, '38').map((s) => s.label)).toEqual(['Isère']);
  });
  it('sans accents ni casse', () => {
    expect(searchZones(deps, 'isere').map((s) => s.code)).toEqual(['38']);
    expect(searchZones(cities, 'bourg').map((s) => s.code)).toEqual(['01053']);
  });
  it('début de mot', () => {
    expect(searchZones(cities, 'bresse').map((s) => s.code)).toEqual(['01053']);
  });
  it('compte les stations', () => {
    expect(cities.find((c) => c.code === '38185')?.stations).toBe(3);
    expect(zoneCandidates(t, zones, 'region').find((r) => r.code === '84')?.stations).toBe(4);
  });
  it('requête vide', () => {
    expect(searchZones(cities, '  ')).toEqual([]);
  });
});

describe('cheapest (mise en avant des moins chères, D46)', () => {
  it('les 3 moins chères, rupture et absence de prix exclues, étoile sur la moins chère', () => {
    const t = decodeStations(file);
    expect(cheapest(t, 0, [0, 1, 2, 3, 4])).toEqual([
      { i: 1, star: true },
      { i: 0, star: false },
      { i: 3, star: false },
    ]);
    expect(cheapest(t, 0, [0, 3], 1)).toEqual([{ i: 0, star: true }]);
    expect(cheapest(t, 0, [2, 4])).toEqual([]);
  });
  it('anneaux réservés aux prix verts : au-dessus de maxPrice, seule l\'étoile reste', () => {
    const t = decodeStations(file);
    // Prix 2,050 / 2,100 / 2,300 : seuil 2,08 → la station à 2,100 et celle à 2,300 sont écartées.
    expect(cheapest(t, 0, [0, 1, 3], 3, 5, 2.08)).toEqual([{ i: 1, star: true }]);
    // La moins chère garde son étoile même au-dessus du seuil.
    expect(cheapest(t, 0, [0, 1, 3], 3, 5, 2.0)).toEqual([{ i: 1, star: true }]);
  });
  it('ex æquo au prix minimum : toutes étoilées, dans la limite de maxStars', () => {
    const tied = decodeStations({ ...file, price: [[2000, 2000, 0, 2000, 0], ...file.price.slice(1)] });
    expect(cheapest(tied, 0, [0, 1, 3], 1)).toEqual([
      { i: 0, star: true },
      { i: 1, star: true },
      { i: 3, star: true },
    ]);
    // Au-delà de maxStars : anneau sans étoile.
    expect(cheapest(tied, 0, [0, 1, 3], 1, 2)).toEqual([
      { i: 0, star: true },
      { i: 1, star: true },
      { i: 3, star: false },
    ]);
  });
  it('ex æquo de la dernière retenue : tous entourés, pas le prix suivant', () => {
    // 1,848 / 1,855 / 1,860 / 1,860 / 1,869 (cas de Castres).
    const t = decodeStations({ ...file, price: [[1860, 1848, 1869, 1855, 1860], ...file.price.slice(1)], ruptTemp: [0, 0, 0, 0, 0], ruptDef: [0, 0, 0, 0, 0] });
    expect(cheapest(t, 0, [0, 1, 2, 3, 4])).toEqual([
      { i: 1, star: true },
      { i: 3, star: false },
      { i: 0, star: false },
      { i: 4, star: false },
    ]);
  });
});
