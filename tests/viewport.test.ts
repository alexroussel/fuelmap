import { describe, expect, it } from 'vitest';
import { hiddenBy } from '../src/map/viewport';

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
