import { describe, expect, it } from 'vitest';
import type { ZonesFile } from '../shared/schema';
import { DEFAULT_FILL, fillGain, fillLabel, fillResult, fillValue, gainText, parseAmount, zoneLabel, type Fill } from '../src/fill';
import { DEFAULT_SELECTION } from '../src/state';

const L: Fill = { by: 'liters', liters: 50, euros: 60 };
const E: Fill = { ...L, by: 'euros' };

describe('calculateur de plein (D52)', () => {
  it('saisie : virgule ou point, bornes, texte refusé', () => {
    expect(['50', '42,5', '42.5', ' 7, '].map((s) => parseAmount(s))).toEqual([50, 42.5, 42.5, 7]);
    for (const s of ['', '0', '-5', 'abc', '1e3', '1001', '1,2,3']) expect(parseAmount(s)).toBeNull();
  });
  it('volume -> coût, moins cher = économie', () => {
    expect(fillValue(L, fillResult(L, 1.855))).toBe('92,75 €');
    expect(fillGain(L, 1.855, 1.942)).toBeCloseTo(4.35);
    expect(gainText(L, fillGain(L, 1.855, 1.942))).toBe('4,35 € de moins que la moyenne');
    expect(gainText(L, fillGain(L, 2, 1.9))).toBe('5,00 € de plus que la moyenne');
  });
  it('montant -> litres, moins cher = plus de litres', () => {
    expect(fillValue(E, fillResult(E, 1.5))).toBe('40,00 L');
    expect(fillGain(E, 1.5, 2)).toBeCloseTo(10);
    expect(gainText(E, fillGain(E, 1.5, 2))).toBe('10,00 L de plus que la moyenne');
    expect(gainText(E, fillGain(E, 2, 1.5))).toBe('10,00 L de moins que la moyenne');
  });
  it('écart affiché = différence des montants affichés', () => {
    const f = { ...L, liters: 42.5 };
    const [min, avg] = [1.831, 1.92435];
    expect(fillValue(f, fillGain(f, min, avg))).toBe(fillValue(f, Number(fillResult(f, avg).toFixed(2)) - Number(fillResult(f, min).toFixed(2))));
    expect(fillValue(f, fillGain(f, min, avg))).toBe('3,96 €');
  });
  it('écart nul et libellés', () => {
    expect(gainText(L, 0.004)).toBe('au prix moyen');
    expect([fillLabel(L), fillLabel({ ...E, euros: 42.5 }), fillLabel(DEFAULT_FILL)]).toEqual(['50 L', '42,5 €', '50 L']);
  });
  it('nom de la zone de la moyenne', () => {
    const z = { regions: [['76', 'Occitanie']], deps: [['81', 'Tarn', '76']], communes: [] } as unknown as ZonesFile;
    const s = DEFAULT_SELECTION;
    expect(zoneLabel(s, z)).toBe('France');
    expect(zoneLabel({ ...s, mode: 'dep', zone: '81' }, z)).toBe('Tarn');
    expect(zoneLabel({ ...s, mode: 'dep', zone: null }, z)).toBe('France');
    expect(zoneLabel({ ...s, mode: 'near' }, z)).toBe('10 km autour de moi');
  });
});
