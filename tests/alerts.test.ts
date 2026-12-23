import { describe, expect, it } from 'vitest';
import type { StationsFile, ZonesFile } from '../shared/schema';
import { crossed, notices, offers, testNotice } from '../pipeline/alerts/check';
import { parseConfig } from '../pipeline/alerts/config';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const MIN = NOW / 60e3;
const zones = {
  communes: [['31555', 'Toulouse', '31', 4360000, 144000], ['93066', 'Saint-Denis', '93', 4893000, 235000], ['97411', 'Saint-Denis', '974', -2088000, 5545000]],
} as unknown as ZonesFile;
const TOPIC = 'sujet = carburants-0123456789ab';
const parse = (s: string) => parseConfig(`${TOPIC}\n${s}`, zones);
/** Stations au nord de Toulouse : [km, prix en millièmes, options]. */
const file = (rows: [number, number, { rupt?: boolean; ageDays?: number }?][]) =>
  ({
    fuels: ['gazole'],
    brands: ['total'],
    id: rows.map((_, i) => i),
    brand: rows.map(() => 0),
    commune: rows.map(() => 0),
    lat: rows.map((r) => Math.round((43.6 + r[0] / 111.195) * 1e5)),
    lon: rows.map(() => 144000),
    price: [rows.map((r) => r[1])],
    time: [rows.map((r) => MIN - (r[2]?.ageDays ?? 0) * 1440)],
    ruptTemp: rows.map((r) => (r[2]?.rupt ? 1 : 0)),
    ruptDef: rows.map(() => 0),
  }) as unknown as StationsFile;

describe('configuration des alertes (D57)', () => {
  it('lit une alerte, avec ou sans rayon, accents et commentaires', () => {
    const c = parse('Gazole 1,75 € toulouse (31) 15 km # travail\r\ndiesel 1.7 Toulouse');
    expect(c.errors).toEqual([]);
    expect(c.rules.map((r) => [r.fuel, r.max, r.place.code, r.km, r.line])).toEqual([['gazole', 1750, '31555', 15, 2], ['gazole', 1700, '31555', 10, 3]]);
  });
  it('commune homonyme : département demandé', () => {
    expect(parse('gazole 1,75 Saint-Denis').errors[0]!.text).toContain('(93) (974)');
    expect(parse('gazole 1,75 saint denis (93)').rules[0]!.place.code).toBe('93066');
  });
  it('erreurs signalées avec leur ligne, sans bloquer les autres', () => {
    const c = parse('kérosène 1,75 Toulouse\ngazole 17,5 Toulouse\ngazole 1,7 Nulleparville\ngazole 1,7 Toulouse 80 km\nbonjour\ngazole 1,7 Toulouse');
    expect(c.errors.map((e) => e.line)).toEqual([2, 3, 4, 5, 6]);
    expect(c.rules).toHaveLength(1);
  });
  it('sujet obligatoire et assez long', () => {
    expect(parseConfig('gazole 1,7 Toulouse', zones).errors).toHaveLength(1);
    expect(parseConfig('sujet = carburant', zones).topic).toBeNull();
  });
});

describe('déclenchement (D57)', () => {
  const rule = parse('gazole 1,75 Toulouse').rules[0]!;
  it('passage sous le seuil, puis seulement une nouvelle baisse d’un centime', () => {
    expect(crossed(rule, 1760, 1750)).toBe(true);
    expect(crossed(rule, null, 1740)).toBe(true);
    expect(crossed(rule, 1740, 1740)).toBe(false);
    expect(crossed(rule, 1740, 1735)).toBe(false);
    expect(crossed(rule, 1740, 1730)).toBe(true);
    expect(crossed(rule, 1800, 1751)).toBe(false);
    expect(crossed(rule, 1740, null)).toBe(false);
  });
  it('ignore hors rayon, ruptures, prix absents et prix oubliés', () => {
    const o = offers(file([[1, 1800], [2, 1700, { rupt: true }], [3, 0], [4, 1200, { ageDays: 40 }], [30, 1500], [5, 1740]]), rule, NOW);
    expect(o.map((x) => x.price)).toEqual([1740, 1800]);
  });
  it('message, lien vers la carte, rien si rien ne change', () => {
    const c = parse('gazole 1,75 Toulouse');
    const [before, after] = [file([[1, 1800], [3, 1790]]), file([[1, 1800], [3, 1739]])];
    const [n] = notices(c, before, after, zones, 'https://x.github.io/fuelmap', NOW);
    expect(n!.title).toBe('Gazole B7 à 1,739 € près de Toulouse');
    expect(n!.message.split('\n')).toHaveLength(2);
    expect(n!.click).toBe('https://x.github.io/fuelmap/?pays=FR&zone=city:31555&carburant=gazole');
    expect(notices(c, after, after, zones, null, NOW)).toEqual([]);
  });
  it('message d’essai : prix actuel et lignes à corriger', () => {
    const n = testNotice(parse('gazole 1,75 Toulouse\nbonjour'), file([[1, 1800]]), zones, NOW);
    expect(n.title).toContain('à corriger');
    expect(n.message).toContain('actuellement 1,800 €');
    expect(n.message).toContain('Ligne 3');
  });
});
