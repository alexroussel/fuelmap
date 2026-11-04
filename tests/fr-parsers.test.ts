import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { interpretDays, parseClock, parseOdsHours } from '../pipeline/fr/hours';
import { parseOdsRecords, type OdsRecord } from '../pipeline/fr/ods';
import { parsePdvXml } from '../pipeline/fr/xml';
import { zonedLocalToEpoch } from '../shared/time';

// Extraits réels des flux du 02-03/11/2026 (Licence Ouverte).
const ods = JSON.parse(readFileSync(new URL('./fixtures/ods-sample.json', import.meta.url), 'utf8')) as OdsRecord[];
const xml = readFileSync(new URL('./fixtures/xml-daily-sample.xml', import.meta.url), 'utf8');

const H = (h: number, m = 0) => h * 60 + m;

describe('flux JSON ODS', () => {
  const { stations, warnings } = parseOdsRecords(ods);
  const byId = new Map(stations.map((s) => [s.id, s]));

  it('lit toutes les stations', () => {
    expect(stations).toHaveLength(3);
    expect(warnings).toEqual([]);
  });

  it('coordonnées décimales depuis geom', () => {
    const s = byId.get(38570003)!;
    expect(s.lat).toBeCloseTo(45.386, 3);
    expect(s.lon).toBeCloseTo(5.998, 3);
  });

  it('prix et heure de MAJ interprétée en heure de Paris', () => {
    const s = byId.get(38570003)!;
    expect(s.prices.gazole).toEqual({ price: 2.199, at: Date.parse('2026-11-02T15:51:51Z') });
    expect(s.prices.e10?.price).toBe(2.113);
    expect(s.prices.sp95).toBeUndefined();
  });

  it('ruptures temporaires et définitives avec leur date de début', () => {
    const s = byId.get(38570003)!;
    expect(s.ruptures.sp95).toEqual({ type: 'temporaire', since: zonedLocalToEpoch('2025-06-06 12:04:17') });
    expect(s.ruptures.e85?.type).toBe('definitive');
    expect(s.ruptures.gplc?.type).toBe('definitive');
    expect(s.ruptures.gazole).toBeUndefined();
  });

  it('métadonnées station', () => {
    const s = byId.get(38570003)!;
    expect(s).toMatchObject({ cp: '38570', city: 'Le Cheylas', highway: false, automate24: true, depCode: '38', regionCode: '84' });
    expect(s.services).toEqual(['Automate CB 24/24']);
  });

  it('horaires : plusieurs plages par jour (horaire en tableau)', () => {
    const s = byId.get(4170002)!;
    expect(s.hours?.days[0]).toEqual([
      [H(8), H(12)],
      [H(14), H(19)],
    ]);
  });

  it('horaires : jours sans plage -> inconnus, jamais "ouvert"', () => {
    expect(byId.get(38570003)!.hours).toBeNull();
    expect(byId.get(92230008)!.hours).toBeNull();
  });

  it('ignore les prix aberrants et les enregistrements sans coordonnées', () => {
    const base = ods[2]!;
    const r = parseOdsRecords([
      { ...base, id: 1, gazole_prix: 0.01 },
      { ...base, id: 2, geom: null, latitude: null, longitude: null },
    ]);
    expect(r.stations).toHaveLength(1);
    expect(r.stations[0]!.prices.gazole).toBeUndefined();
    expect(r.warnings).toHaveLength(2);
  });

  it('récupère une rupture présente seulement dans les listes agrégées', () => {
    const r = parseOdsRecords([{ ...ods[2]!, gplc_rupture_type: null, carburants_rupture_temporaire: 'GPLc' }]);
    expect(r.stations[0]!.ruptures.gplc).toEqual({ type: 'temporaire', since: null });
  });
});

describe('flux XML roulez-eco', () => {
  const stations = parsePdvXml(xml);
  const byId = new Map(stations.map((s) => [s.id, s]));

  it('lit les pdv, coordonnées ×100 000', () => {
    expect(stations.map((s) => s.id)).toEqual([1000007, 1000001, 12150006]);
    const s = byId.get(1000007)!;
    expect(s.lat).toBeCloseTo(46.221, 3);
    expect(s.lon).toBeCloseTo(5.245, 3);
    expect(s.addr).toBe('AVENUE FRANCOIS PIGNIER');
  });

  it('prix avec heure locale au format AAAA-MM-JJTHH:MM:SS', () => {
    expect(byId.get(1000007)!.prices.gazole).toEqual({ price: 2.183, at: Date.parse('2026-11-02T08:46:00Z') });
  });

  it('ruptures en cours', () => {
    const s = byId.get(1000007)!;
    expect(s.ruptures.e85?.type).toBe('definitive');
    expect(s.ruptures.gplc?.since).toBe(zonedLocalToEpoch('2023-10-31T09:49:33'));
  });

  it('horaires, jour fermé, automate', () => {
    const s = byId.get(1000007)!;
    expect(s.automate24).toBe(true);
    expect(s.hours?.days[0]).toEqual([[H(8, 30), H(19)]]);
    expect(s.hours?.days[6]).toBe(0);
    expect(byId.get(1000001)!.hours?.days).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it('autoroute, accents (fichier décodé), services', () => {
    const s = byId.get(12150006)!;
    expect(s.highway).toBe(true);
    expect(s.city).toBe('Sévérac-le-Château');
    expect(s.addr).toBe("AUTOROUTE A75 - AIRE DE L'AVEYRON");
    expect(s.services).toContain('Bornes électriques');
  });

  it('ignore une rupture terminée (date de fin renseignée)', () => {
    const s = parsePdvXml(
      '<pdv id="1" latitude="4500000" longitude="500000" cp="01000" pop="R"><rupture id="1" nom="Gazole" debut="2026-01-01T00:00:00" fin="2026-01-02T00:00:00" type="temporaire"/></pdv>',
    );
    expect(s[0]!.ruptures).toEqual({});
  });

  it('valeurs en millièmes des anciens fichiers', () => {
    const s = parsePdvXml('<pdv id="1" latitude="4500000" longitude="500000" cp="01000" pop="R"><prix nom="Gazole" id="1" maj="2015-01-02 08:00:00" valeur="1239"/></pdv>');
    expect(s[0]!.prices.gazole?.price).toBe(1.239);
  });
});

describe('horaires', () => {
  it('parseClock', () => {
    expect(parseClock('08.30')).toBe(H(8, 30));
    expect(parseClock('8:05')).toBe(H(8, 5));
    expect(parseClock('24.00')).toBe(H(24));
    expect(parseClock('25.00')).toBeNull();
    expect(parseClock('')).toBeNull();
  });

  it('plage ouverture == fermeture ignorée ("01.00-01.00")', () => {
    expect(interpretDays([{ id: 1, closed: false, slots: [['01.00', '01.00']] }])).toBeNull();
  });

  it('JSON illisible', () => {
    expect(parseOdsHours('{pas du json')).toBeNull();
    expect(parseOdsHours(null)).toBeNull();
  });
});
