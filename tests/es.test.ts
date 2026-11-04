import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { enrichSpain, spainRefs } from '../pipeline/es';
import { ES_TILE_FIELDS, esNumber } from '../pipeline/es/fuels';
import { parseEsDate, parseEsHours, parseEsResponse, type EsResponse } from '../pipeline/es/parse';
import { ES_PROVINCES, ES_REGIONS } from '../pipeline/es/zones';
import { TILE_FUELS } from '../shared/fuels';

// Extrait réel du flux du ministère (03/11/2026).
const sample = JSON.parse(readFileSync(new URL('./fixtures/es-sample.json', import.meta.url), 'utf8')) as EsResponse;
const H = (h: number, m = 0) => h * 60 + m;

describe('correspondance carburants ES -> tuiles FR', () => {
  it('chaque tuile a au moins une colonne espagnole', () => {
    expect(ES_TILE_FIELDS.map(([f]) => f)).toEqual([...TILE_FUELS]);
  });

  const { stations } = parseEsResponse(sample);
  const byId = new Map(stations.map((s) => [s.id, s]));

  it('Gasóleo A -> Gazole, Gasolina 95 E5 -> SP95', () => {
    expect(byId.get(4375)!.prices).toEqual({ gazole: { price: 1.839, at: null }, sp95: { price: 1.699, at: null } });
  });
  it('Gasolina 95 E10 -> E10, Gasolina 98 E5 -> SP98', () => {
    expect(byId.get(3434)!.prices.e10?.price).toBe(1.864);
    expect(byId.get(3434)!.prices.sp98?.price).toBe(1.934);
  });
  it('Gasolina 95 E85 -> E85 ; à défaut Bioetanol -> E85', () => {
    expect(byId.get(875)!.prices.e85?.price).toBe(3);
    expect(byId.get(9699)!.prices.e85?.price).toBe(2.399);
  });
  it('GLP -> GPLc', () => {
    expect(byId.get(3685)!.prices.gplc?.price).toBe(1.139);
  });
  it('carburants sans tuile gardés pour la popup (Gasóleo B, Premium…)', () => {
    expect(byId.get(4375)!.other).toEqual([['Gasóleo B (usage agricole / professionnel)', 1.589]]);
    expect(byId.get(875)!.other).toContainEqual(['Gazole premium (Gasóleo Premium)', 2.059]);
  });
  it('pas d’heure par prix ni de rupture dans le flux espagnol', () => {
    for (const s of stations) {
      expect(Object.values(s.prices).every((p) => p.at === null)).toBe(true);
      expect(s.ruptures).toEqual({});
    }
  });
});

describe('parseEsResponse', () => {
  const r = parseEsResponse(sample);
  it('stations, zones, commune, enseigne, heure d’extraction', () => {
    expect(r.stations).toHaveLength(5);
    const s = r.stations.find((x) => x.id === 9699)!;
    expect(s).toMatchObject({ depCode: '15', regionCode: '12', sourceName: 'STAROIL', sourceCommune: { code: '2196', name: 'Santiago de Compostela' } });
    expect(s.lat).toBeCloseTo(42.8, 0);
    expect(r.sourceAt).toBe(Date.parse('2026-11-03T20:20:45Z'));
  });
  it('ignore la vente réservée et les stations sans coordonnées', () => {
    const base = sample.ListaEESSPrecio![0]!;
    const x = parseEsResponse({ ListaEESSPrecio: [{ ...base, 'Tipo Venta': 'R' }, { ...base, IDEESS: '2', Latitud: '' }] });
    expect(x.stations).toHaveLength(0);
    expect(x.warnings).toHaveLength(2);
  });
  it('réponse invalide', () => {
    expect(() => parseEsResponse({ ResultadoConsulta: 'ERROR' })).toThrow(/ERROR/);
  });
});

describe('parseEsHours', () => {
  it('tous les jours, 24 h', () => {
    expect(parseEsHours('L-D: 24H')?.days).toEqual(Array(7).fill([[0, 1440]]));
  });
  it('groupes de jours et plages multiples', () => {
    const h = parseEsHours('L-J: 00:00-02:00 y 06:00-23:59; V-S: 00:00-23:59; D: 00:00-02:00 y 06:00-23:59')!;
    expect(h.days[0]).toEqual([
      [0, H(2)],
      [H(6), 1440],
    ]);
    expect(h.days[4]).toEqual([[0, 1440]]);
    expect(h.days[6]).toEqual(h.days[0]);
  });
  it('jours non cités : inconnus', () => {
    const h = parseEsHours('L: 06:00-23:00')!;
    expect(h.days[0]).toEqual([[H(6), H(23)]]);
    expect(h.days.slice(1)).toEqual([null, null, null, null, null, null]);
  });
  it('variantes d’écriture (heure sur 1 chiffre, espace avant le tiret)', () => {
    expect(parseEsHours('L-S: 8:00 -21:00; D: 08:00-14:00 y 16:00-21:00')!.days[5]).toEqual([[H(8), H(21)]]);
  });
  it('fermeture à minuit', () => {
    expect(parseEsHours('L-D: 06:00-00:00')!.days[2]).toEqual([[H(6), 0]]);
  });
  it('illisible ou vide', () => {
    expect(parseEsHours('')).toBeNull();
    expect(parseEsHours('Consultar')).toBeNull();
  });
});

describe('outils ES', () => {
  it('esNumber', () => {
    expect(esNumber('1,839')).toBe(1.839);
    expect(esNumber('')).toBeNull();
    expect(esNumber(undefined)).toBeNull();
  });
  it('parseEsDate (heure de Madrid, été/hiver)', () => {
    expect(parseEsDate('03/11/2026 21:20:45')).toBe(Date.parse('2026-11-03T20:20:45Z'));
    expect(parseEsDate('02/07/2026 9:05')).toBe(Date.parse('2026-07-02T07:05:00Z'));
    expect(parseEsDate('hier')).toBeNull();
  });
  it('52 provinces rattachées à une des 19 communautés', () => {
    const regions = new Set(ES_REGIONS.map((r) => r[0]));
    expect(ES_PROVINCES).toHaveLength(52);
    expect(ES_PROVINCES.every((p) => regions.has(p[2]))).toBe(true);
  });
  it('enrichissement : marque depuis le Rótulo, zone = province, municipios', () => {
    const st = enrichSpain(parseEsResponse(sample).stations, null);
    expect(Object.fromEntries(st.map((s) => [s.id, s.brand]))).toEqual({ 4375: 'other', 875: 'other', 9699: 'other', 3685: 'repsol', 3434: 'moeve' });
    expect(st.find((s) => s.id === 3685)).toMatchObject({ zone: '03', communeCode: '203', name: 'REPSOL' });
    const refs = spainRefs(st);
    expect(refs.communes.get('2196')?.[0]).toBe('Santiago de Compostela');
    expect(refs.communes.get('2196')?.[1]).toBe('15');
  });
});
