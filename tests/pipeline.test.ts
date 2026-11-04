import { describe, expect, it } from 'vitest';
import { brandForStation } from '../pipeline/fr/brands';
import { CommuneIndex, cityKey, depFromCp, type Commune } from '../pipeline/fr/communes';
import type { RawStation, Station } from '../pipeline/model';
import { buildCountryOutput } from '../pipeline/output';
import { validateStations } from '../pipeline/validate';
import { decodeServices, encodeServices } from '../shared/services';
import { FLAG_AUTOMATE_24, FLAG_HIGHWAY } from '../shared/schema';
import { fromEpochMinutes } from '../shared/time';

const raw = (id: number, over: Partial<RawStation> = {}): RawStation => ({
  id,
  lat: 45,
  lon: 5,
  addr: '1 rue',
  cp: '38000',
  city: 'Grenoble',
  highway: false,
  automate24: false,
  depCode: '38',
  regionCode: '84',
  prices: { gazole: { price: 2.1, at: Date.parse('2026-11-03T10:00:00Z') } },
  ruptures: {},
  hours: null,
  services: [],
  ...over,
});

describe('validateStations', () => {
  const many = (n: number, priced = n) => Array.from({ length: n }, (_, i) => raw(i + 1, i < priced ? {} : { prices: {} }));

  it('accepte un jeu complet', () => {
    const v = validateStations(many(100), { minStations: 90, previousCount: 100 });
    expect(v.ok).toBe(true);
    expect(v.withPrice).toBe(100);
  });

  it('rejette un fichier tronqué', () => {
    expect(validateStations(many(50), { minStations: 90 }).ok).toBe(false);
    expect(validateStations(many(95), { minStations: 90, previousCount: 200 }).ok).toBe(false);
  });

  it('rejette un fichier quasi sans prix', () => {
    expect(validateStations(many(100, 10), { minStations: 90 }).ok).toBe(false);
  });

  it('rejette les identifiants en double', () => {
    expect(validateStations([...many(100), raw(1)], { minStations: 90 }).errors[0]).toMatch(/double/);
  });

  it('signale des heures dans le futur (fuseau mal interprété)', () => {
    const now = Date.parse('2026-11-03T09:00:00Z');
    const v = validateStations(many(100), { minStations: 90, now });
    expect(v.ok).toBe(true);
    expect(v.warnings[0]).toMatch(/fuseau/);
  });
});

describe('communes', () => {
  const c = (code: string, name: string, cps: string[], lat: number, lon: number, dep: string): Commune => ({
    code,
    name,
    cps,
    lat,
    lon,
    dep,
    region: '84',
    key: cityKey(name),
  });
  const index = new CommuneIndex([
    c('01344', 'Saint-Denis-lès-Bourg', ['01000'], 46.2, 5.19, '01'),
    c('01053', 'Bourg-en-Bresse', ['01000'], 46.2, 5.22, '01'),
    c('75056', 'Paris', ['75001', '75015'], 48.86, 2.35, '75'),
    c('38185', 'Grenoble', ['38000', '38100'], 45.18, 5.72, '38'),
    c('38421', 'Saint-Martin-d’Hères', ['38400'], 45.17, 5.76, '38'),
  ]);

  it('cityKey', () => {
    expect(cityKey('ST DENIS LES BOURG CEDEX 2')).toBe('SAINT DENIS LES BOURG');
    expect(cityKey('Paris 15e Arrondissement')).toBe('PARIS');
    expect(cityKey('STE FOY')).toBe('SAINTE FOY');
  });

  it('depFromCp', () => {
    expect(depFromCp('01000')).toBe('01');
    expect(depFromCp('20000')).toBe('2A');
    expect(depFromCp('20200')).toBe('2B');
    expect(depFromCp('97400')).toBe('974');
    expect(depFromCp('x')).toBeNull();
  });

  it('CP partagé : départage par le nom', () => {
    expect(index.match({ cp: '01000', city: 'SAINT-DENIS-LèS-BOURG', lat: 46.21, lon: 5.2 })?.code).toBe('01344');
    expect(index.match({ cp: '01000', city: 'BOURG EN BRESSE', lat: 46.2, lon: 5.2 })?.code).toBe('01053');
  });

  it('CP partagé, nom illisible : commune la plus proche', () => {
    expect(index.match({ cp: '01000', city: '???', lat: 46.2, lon: 5.221 })?.code).toBe('01053');
  });

  it('CP unique (arrondissements de Paris)', () => {
    expect(index.match({ cp: '75015', city: 'PARIS 15', lat: 48.84, lon: 2.29 })?.code).toBe('75056');
  });

  it('CP incohérent avec le département de la source : rattachement par nom (cas réel 45300010)', () => {
    const idx = new CommuneIndex([
      c('45110', 'Courcy-aux-Loges', ['45300'], 48.06, 2.22, '45'),
      c('45252', 'Pithiviers', ['45300'], 48.17, 2.25, '45'),
      c('79202', 'Parthenay', ['79200'], 46.65, -0.25, '79'),
      c('79001', 'Adilly', ['79200'], 46.7, -0.32, '79'),
    ]);
    expect(idx.match({ cp: '45300', city: 'Parthenay', lat: 46.645, lon: -0.2506, depCode: '79' })?.code).toBe('79202');
    // Sans département dans la source : la distance (> 50 km) suffit à rejeter le CP.
    expect(idx.match({ cp: '45300', city: 'Parthenay', lat: 46.645, lon: -0.2506 })?.code).toBe('79202');
  });

  it('CP CEDEX inconnu : plus proche dans le département', () => {
    expect(index.match({ cp: '38044', city: 'GRENOBLE CEDEX 9', lat: 45.17, lon: 5.75, depCode: '38' })?.code).toBe('38185');
    expect(index.match({ cp: '38999', city: '', lat: 45.169, lon: 5.761 })?.code).toBe('38421');
  });
});

describe('brandForStation', () => {
  const src = {
    referentiel: new Map([
      [1, 'Total Access'],
      [2, 'Garage Delmas'],
      [3, 'Indépendante'],
    ]),
    osm: new Map([[4, { name: 'Relais du Col', 'brand:wikidata': 'Q57980752' }]]),
    previous: new Map([[5, 'esso']]),
  };
  it('référentiel, nom propre, OSM, publication précédente', () => {
    expect(brandForStation(1, src)).toEqual({ brand: 'total-access', name: 'Total Access' });
    expect(brandForStation(2, src)).toEqual({ brand: 'other', name: 'Garage Delmas' });
    expect(brandForStation(3, src)).toEqual({ brand: 'other', name: null });
    expect(brandForStation(4, src)).toEqual({ brand: 'elan', name: 'Relais du Col' });
    expect(brandForStation(5, src)).toEqual({ brand: 'esso', name: null });
    expect(brandForStation(6, src)).toEqual({ brand: 'other', name: null });
  });
});

describe('services', () => {
  it('aller-retour du masque, libellés inconnus remontés', () => {
    const { mask, unknown } = encodeServices(['Automate CB 24/24', 'Bornes électriques', 'Téléportation']);
    expect(decodeServices(mask)).toEqual(['cb24', 'ev']);
    expect(unknown).toEqual(['Téléportation']);
  });
});

describe('buildCountryOutput', () => {
  const st = (id: number, over: Partial<Station>): Station => ({ ...raw(id), brand: 'total', name: null, zone: '38', communeCode: '38185', ...over });
  const out = buildCountryOutput(
    'FR',
    [
      st(20, {
        brand: 'other',
        name: 'Garage Delmas',
        zone: '01',
        communeCode: '01053',
        highway: true,
        automate24: true,
        services: ['Bornes électriques'],
        prices: {},
        ruptures: { sp95: { type: 'temporaire', since: Date.parse('2026-11-01T10:00:00Z') }, gplc: { type: 'definitive', since: null } },
      }),
      st(10, {}),
    ],
    {
      regions: [
        ['84', 'Auvergne-Rhône-Alpes'],
        ['11', 'Île-de-France'],
      ],
      deps: [
        ['01', 'Ain', '84'],
        ['38', 'Isère', '84'],
        ['75', 'Paris', '11'],
      ],
      communes: new Map([
        ['01053', ['Bourg-en-Bresse', '01', 46.2, 5.22]],
        ['38185', ['Grenoble', '38', 45.18, 5.72]],
      ]),
    },
    '2026-11-03T20:00:00Z',
  );
  const f = out.stations;

  it('colonnes triées par id et tables de référence', () => {
    expect(f.id).toEqual([10, 20]);
    expect(f.brands).toEqual(['other', 'total']);
    expect(f.brand.map((b) => f.brands[b])).toEqual(['total', 'other']);
    expect(f.zone.map((z) => f.zones[z])).toEqual(['38', '01']);
    expect(f.lat[0]).toBe(4500000);
  });

  it('prix en millièmes, heure en minutes epoch, 0 = absent', () => {
    expect(f.price[0]).toEqual([2100, 0]);
    expect(fromEpochMinutes(f.time[0]![0]!)).toBe(Date.parse('2026-11-03T10:00:00Z'));
    expect(f.time[0]![1]).toBe(0);
  });

  it('drapeaux, services et masques de rupture', () => {
    expect(f.flags).toEqual([0, FLAG_HIGHWAY | FLAG_AUTOMATE_24]);
    expect(decodeServices(f.services[1]!)).toEqual(['ev']);
    expect(f.ruptTemp).toEqual([0, 1 << 1]); // sp95 = index 1
    expect(f.ruptDef).toEqual([0, 1 << 5]); // gplc = index 5
  });

  it('communes et zones limitées à celles utilisées', () => {
    expect(out.zones.communes.map((c) => c[0])).toEqual(['01053', '38185']);
    expect(f.commune).toEqual([1, 0]);
    expect(out.zones.deps.map((d) => d[0])).toEqual(['01', '38']);
    expect(out.zones.regions).toEqual([['84', 'Auvergne-Rhône-Alpes']]);
  });

  it('fichiers de détail par département', () => {
    expect(out.details.map((d) => d.zone)).toEqual(['01', '38']);
    expect(out.details[0]!.items['20']).toEqual({
      name: 'Garage Delmas',
      addr: '1 rue',
      cp: '38000',
      city: 'Grenoble',
      rupt: { sp95: ['t', Date.parse('2026-11-01T10:00:00Z') / 60000], gplc: ['d', 0] },
    });
  });
});

describe('codes de zone (chemins de fichiers)', () => {
  it("n'accepte que les codes département / province", async () => {
    const { isSafeZone, paths } = await import('../shared/schema');
    for (const z of ['01', '2A', '2B', '974', '52']) expect(isSafeZone(z)).toBe(true);
    for (const z of ['../x', '..', '', '38/../..', '1', '2C', 'AB', '0001']) expect(isSafeZone(z)).toBe(false);
    expect(() => paths.details('FR', '../../etc')).toThrow(/invalide/);
  });

  it('un code de département hostile dans la source est remplacé, pas utilisé comme chemin', async () => {
    const { pickZone } = await import('../pipeline/fr/index');
    expect(pickZone('38', '38', '38000')).toBe('38');
    expect(pickZone('../../www', '38', '38000')).toBe('38');
    expect(pickZone('../../www', undefined, '20200')).toBe('2B');
    expect(pickZone('..', undefined, 'CEDEX')).toBe('00');
  });
});
