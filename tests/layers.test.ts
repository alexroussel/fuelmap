import { createExpression, latest } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { markerImage, parseMarker, rampColor, stationLayers } from '../src/map/layers';

/** Évalue l'expression comme MapLibre. */
const imageOf = (properties: Record<string, unknown>, lo = 1.8, hi = 2): string => {
  const e = createExpression(markerImage(lo, hi), latest.layout_symbol['icon-image'] as never);
  if (e.result === 'error') throw new Error(JSON.stringify(e.value));
  return String(e.value.evaluate({ zoom: 13 }, { type: 'Point', properties } as never));
};
const st = (p: number, more = {}) => ({ b: 'netto', p, r: 0, s: 0, ...more });

describe('marqueurs (D50)', () => {
  it('nom d’image -> enseigne, couleur, prix', () => {
    expect(parseMarker(imageOf(st(1.8)))).toEqual({ brand: 'netto', color: rampColor(0), label: '1,800', stale: false });
    expect(parseMarker(imageOf(st(1.9, { s: 1 })))).toEqual({ brand: 'netto', color: rampColor(0.5), label: '1,900', stale: true });
    expect(parseMarker(imageOf(st(2.5)))!.color).toBe(rampColor(1));
    expect(parseMarker(imageOf(st(1.2)))!.color).toBe(rampColor(0));
  });
  it('rupture : gris, sans prix ; autre image ignorée', () => {
    expect(parseMarker(imageOf(st(99, { r: 1 })))).toMatchObject({ label: 'rupture', color: '#8a9099' });
    expect(parseMarker('best-tag')).toBeNull();
  });
  it('couleurs du dégradé', () => {
    expect([0, 0.5, 1].map(rampColor)).toEqual(['rgb(26, 152, 80)', 'rgb(227, 154, 15)', 'rgb(215, 48, 39)']);
  });
  it('les moins chères de la vue sont au-dessus de toutes les autres stations', () => {
    const ids = stationLayers().map((l) => l.id);
    expect(ids.filter((id) => /station|best/.test(id))).toEqual(['stations', 'station-markers', 'best-ring', 'best-dots', 'best-markers', 'best-tag']);
  });
});
