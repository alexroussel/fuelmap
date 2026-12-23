import { describe, expect, it } from 'vitest';
import { hiddenBy, panToShow } from '../src/map/viewport';

// Panneau replié en haut à gauche sur ordinateur.
const panel = { left: 12, top: 12, right: 392, bottom: 273 };

describe('hiddenBy (station cachée par le panneau)', () => {
  it('sous le panneau : cachée', () => {
    expect(hiddenBy({ x: 200, y: 100 }, panel)).toBe(true);
  });
  it('à droite du panneau, même à sa hauteur : visible', () => {
    expect(hiddenBy({ x: 420, y: 30 }, panel)).toBe(false);
  });
  it('sous le bord du panneau : visible', () => {
    expect(hiddenBy({ x: 200, y: 300 }, panel)).toBe(false);
  });
  it('juste au bord (moins de la marge) : visible', () => {
    expect(hiddenBy({ x: 388, y: 100 }, panel)).toBe(false);
  });
});

describe('panToShow (popup entièrement visible)', () => {
  const phone = { width: 375, height: 812 };
  const sheet = { left: 0, top: 598, right: 375, bottom: 812 };
  it('mobile : popup passée derrière la feuille du bas, la carte remonte', () => {
    expect(panToShow({ left: 11, top: 90, right: 351, bottom: 630 }, phone, sheet)).toEqual([0, 40]);
  });
  it('trop grande : le haut reste visible', () => {
    expect(panToShow({ left: 11, top: 50, right: 351, bottom: 665 }, phone, sheet)).toEqual([0, 42]);
  });
  it('ordinateur : coupée en haut et sous le panneau de gauche', () => {
    expect(panToShow({ left: 300, top: -20, right: 640, bottom: 400 }, { width: 1200, height: 900 }, { left: 12, top: 12, right: 392, bottom: 888 })).toEqual([-100, -28]);
  });
  it('déjà visible : aucun mouvement', () => {
    expect(panToShow({ left: 500, top: 100, right: 840, bottom: 500 }, { width: 1200, height: 900 }, null)).toEqual([0, 0]);
  });
});
