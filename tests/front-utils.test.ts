import { describe, expect, it } from 'vitest';
import { formatDay, openState, parisClock } from '../src/hours';
import { DEFAULT_SELECTION } from '../src/state';
import { fromQuery, toQuery } from '../src/urlstate';
import { ago } from '../src/format';

const H = (h: number, m = 0) => h * 60 + m;
// Mardi 03/11/2026 (heure d'hiver, UTC+1)
const tue = (h: number, m = 0) => Date.UTC(2026, 10, 3, h - 1, m);

describe('parisClock', () => {
  it('jour et minute en heure de Paris', () => {
    expect(parisClock(tue(9, 30))).toEqual({ day: 1, minute: H(9, 30) });
    expect(parisClock(Date.UTC(2026, 10, 2, 23, 30))).toEqual({ day: 1, minute: H(0, 30) }); // lundi 23:30 UTC = mardi 00:30
  });
});

describe('openState', () => {
  const week = (d: [number, number][] | 0 | null) => ({ days: [d, d, d, d, d, d, d] });
  it('dans / hors des plages, pause de midi', () => {
    const h = week([
      [H(8), H(12)],
      [H(14), H(19)],
    ]);
    expect(openState(h, tue(9))).toBe('open');
    expect(openState(h, tue(13))).toBe('closed');
    expect(openState(h, tue(19))).toBe('closed');
    expect(openState(h, tue(18, 59))).toBe('open');
  });
  it('jour fermé, horaires inconnus', () => {
    expect(openState(week(0), tue(10))).toBe('closed');
    expect(openState(week(null), tue(10))).toBe('unknown');
    expect(openState(null, tue(10))).toBe('unknown');
  });
  it('plage qui déborde après minuit', () => {
    const h = week([[H(6), H(2)]]);
    expect(openState(h, tue(1))).toBe('open'); // plage de lundi 06:00 -> mardi 02:00
    expect(openState(h, tue(3))).toBe('closed');
    expect(openState(h, tue(23))).toBe('open');
  });
});

describe('formatDay', () => {
  it('libellés', () => {
    expect(formatDay([[H(8), H(12)], [H(14), H(19, 30)]])).toBe('08:00–12:00, 14:00–19:30');
    expect(formatDay([[0, H(24)]])).toBe('24 h/24');
    expect(formatDay(0)).toBe('fermé');
    expect(formatDay(null)).toBe('non communiqué');
  });
});

describe('état dans l’URL', () => {
  it('sélection par défaut : URL vide', () => {
    expect(toQuery(DEFAULT_SELECTION)).toBe('');
  });
  it('aller-retour', () => {
    const sel = { ...DEFAULT_SELECTION, mode: 'dep' as const, zone: '38', fuel: 'e10' as const, brands: 'all' as const, radiusKm: 25 };
    const q = toQuery(sel);
    expect(q).toBe('?zone=dep%3A38&carburant=e10&marques=toutes&rayon=25');
    expect(fromQuery(q)).toEqual({ ...sel, near: null });
  });
  it('ne met jamais la position « Autour de moi » dans l’URL', () => {
    const q = toQuery({ ...DEFAULT_SELECTION, mode: 'near', near: { lat: 45.1, lon: 5.7 } });
    expect(q).toBe('');
    expect(fromQuery('?zone=near').mode).toBe('country');
  });
  it('ignore les valeurs invalides', () => {
    const s = fromQuery('?pays=XX&carburant=kerosene&rayon=500&zone=lune:1');
    expect(s).toEqual({ ...DEFAULT_SELECTION, near: null });
  });
  it('Espagne : toutes les marques par défaut, omis de l’URL', () => {
    expect(fromQuery('?pays=ES').brands).toBe('all');
    expect(toQuery({ ...DEFAULT_SELECTION, country: 'ES', brands: 'all' })).toBe('?pays=ES');
    expect(toQuery({ ...DEFAULT_SELECTION, country: 'ES', brands: ['repsol'] })).toBe('?pays=ES&marques=repsol');
    // Retour en France depuis une sélection espagnole mémorisée : défaut France (TotalEnergies).
    expect(fromQuery('?pays=FR', { ...DEFAULT_SELECTION, country: 'ES', brands: 'all' }).brands).toEqual(DEFAULT_SELECTION.brands);
  });
  it('liste de marques', () => {
    expect(fromQuery('?marques=esso,bp').brands).toEqual(['esso', 'bp']);
  });
});

describe('ago', () => {
  it('format relatif + absolu', () => {
    const now = Date.UTC(2026, 10, 3, 20, 12);
    expect(ago(now - 2 * 3600e3, now)).toBe('il y a 2 h — 03/11 19:12');
    expect(ago(now - 5 * 60e3, now)).toMatch(/^il y a 5 min/);
    expect(ago(now - 3 * 86400e3, now)).toMatch(/^il y a 3 j/);
    expect(ago(0, now)).toBe('heure inconnue');
  });
});
