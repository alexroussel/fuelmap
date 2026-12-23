import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Previous } from '../pipeline/lib/previous';
import { TILE_FUELS } from '../shared/fuels';
import { FLAG_AUTOMATE_24, FLAG_HIGHWAY, SCHEMA_VERSION, paths, type DayHours, type StationsFile, type ZonesFile } from '../shared/schema';
import { encodeServices } from '../shared/services';
import { NO_FILTERS, activeCount, filtersFromParam, filtersToParam, type Filters } from '../src/advanced';
import { decodeStations } from '../src/data';
import { filterStations } from '../src/filter';
import { DEFAULT_SELECTION } from '../src/state';
import { fromQuery, toQuery } from '../src/urlstate';

const week = (d: DayHours): DayHours[] => Array.from({ length: 7 }, () => d);
const svc = (...s: string[]) => encodeServices(s).mask;
const NOON = Date.parse('2026-12-23T11:30:00Z'); // 12:30 à Paris

/** 1 : 8 h–20 h, autoroute, lavage auto + toilettes. 2 : ferme à midi, lavage manuel. 3 : automate, sans horaires. 4 : rien de connu. 5 : 24 h/24. */
const file = (country: 'FR' | 'ES' = 'FR', zone = '81'): StationsFile => ({
  schema: SCHEMA_VERSION, country, generatedAt: '', fuels: [...TILE_FUELS], brands: ['total'], zones: [zone],
  id: [1, 2, 3, 4, 5], lat: Array(5).fill(4360000), lon: Array(5).fill(220000), brand: Array(5).fill(0), zone: Array(5).fill(0), commune: Array(5).fill(-1),
  flags: [FLAG_HIGHWAY, 0, FLAG_AUTOMATE_24, 0, 0],
  services: [svc('Lavage automatique', 'Toilettes publiques'), svc('Lavage manuel'), 0, 0, 0],
  price: TILE_FUELS.map(() => Array(5).fill(1800)), time: TILE_FUELS.map(() => Array(5).fill(0)), ruptTemp: Array(5).fill(0), ruptDef: Array(5).fill(0),
  hours: [0, 1, -1, -1, 2],
  schedules: [week([[480, 1200]]), week([[480, 720]]), week([[0, 1440]])],
});
const zones = { regions: [], deps: [], communes: [] } as unknown as ZonesFile;
const run = (f: Partial<Filters>, t = decodeStations(file()), now = NOON) => {
  const r = filterStations(t, zones, { ...DEFAULT_SELECTION, country: t.country, filters: { ...NO_FILTERS, ...f } }, now);
  return { ids: [...r.indices].map((i) => t.id[i]), unknown: r.unknownHours, count: r.brandCounts.get('total') ?? 0 };
};

describe('filtres avancés (D53)', () => {
  it('ouvert maintenant : horaires ou automate ; inconnues masquées et comptées', () => {
    expect(run({ open: true })).toEqual({ ids: [1, 3, 5], unknown: 1, count: 3 });
    expect(run({ open: true }, undefined, NOON + 9 * 3600e3).ids).toEqual([3, 5]); // 21:30
    expect(run({}).unknown).toBe(0);
  });
  it('24 h/24 : automate ou semaine complète', () => expect(run({ h24: true }).ids).toEqual([3, 5]));
  it('autoroute / hors autoroute', () => {
    expect(run({ road: 'highway' }).ids).toEqual([1]);
    expect(run({ road: 'other' }).ids).toEqual([2, 3, 4, 5]);
  });
  it('services : tous exigés, chaque groupe se contente de l’un des siens', () => {
    expect(run({ services: ['lavage'] }).ids).toEqual([1, 2]);
    expect(run({ services: ['lavage', 'wc'] }).ids).toEqual([1]);
  });
  it('Espagne : services et autoroute ignorés, Canaries une heure plus tôt', () => {
    const f = { services: ['lavage'], road: 'highway' as const };
    expect(run(f, decodeStations(file('ES', '28'))).ids).toHaveLength(5);
    expect(activeCount({ ...NO_FILTERS, ...f, open: true }, 'ES')).toBe(1);
    const at = Date.parse('2026-12-23T07:30:00Z'); // 8:30 à Madrid, 7:30 aux Canaries
    expect(run({ open: true }, decodeStations(file('ES', '28')), at).ids).toContain(1);
    expect(run({ open: true }, decodeStations(file('ES', '35')), at).ids).not.toContain(1);
  });
  it('fichier publié avant D53 : horaires inconnus, pas d’erreur', () => {
    const { hours, schedules, ...old } = file();
    expect(run({ open: true }, decodeStations(old))).toMatchObject({ ids: [3], unknown: 4 });
  });
  it('URL : aller-retour, valeurs inconnues ignorées', () => {
    const f: Filters = { open: true, h24: true, road: 'other', services: ['lavage', 'ev'] };
    expect(filtersFromParam(filtersToParam(f))).toEqual(f);
    expect(filtersFromParam('x,piscine')).toEqual(NO_FILTERS);
    expect(fromQuery(toQuery({ ...DEFAULT_SELECTION, filters: f })).filters).toEqual(f);
    expect(fromQuery('?carburant=e10', { ...DEFAULT_SELECTION, filters: f }).filters).toEqual(NO_FILTERS);
    expect(toQuery(DEFAULT_SELECTION)).toBe('');
  });
  it('republication d’une ancienne version : horaires repris des fichiers de détail', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'carbu-'));
    const { hours, schedules, ...old } = file('ES', '28');
    const put = async (rel: string, data: unknown) => {
      await mkdir(dirname(join(dir, rel)), { recursive: true });
      await writeFile(join(dir, rel), JSON.stringify(data));
    };
    await put(paths.stations('ES'), old);
    await put(paths.zones('ES'), zones);
    const h = { days: week([[480, 1200]]) };
    await put(paths.details('ES', '28'), { items: { 1: { hours: h }, 2: {}, 5: { hours: h } } });
    expect(await new Previous(dir, null).restoreCountry('ES')).toBe(true);
    const out = JSON.parse(await readFile(join(dir, paths.stations('ES')), 'utf8')) as StationsFile;
    expect(out.hours).toEqual([0, -1, -1, -1, 0]);
    expect(out.schedules).toEqual([h.days]);
    await rm(dir, { recursive: true });
  });
});
