import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl';
import { BEST_TAG, MARKER, type MarkerSpec } from './badges';

export const SOURCE = 'stations';
export const NEAR_SOURCE = 'near';
/** Stations les moins chères de la vue (mises en avant, D46). */
export const BEST_SOURCE = 'best';

/** Valeur de `p` pour une station en rupture : hors échelle, ignorée par le minimum des clusters. */
export const RUPTURE_PRICE = 99;

const GREEN = '#1a9850';
// Ambre plutôt que jaune vif : le prix est écrit en blanc sur cette couleur (D46).
const YELLOW = '#e39a0f';
const RED = '#d73027';
export const GRAY = '#8a9099';

/** Dégradé vert → jaune → rouge entre `lo` et `hi` (prix relatifs à la zone affichée, D15). */
export function ramp(value: ExpressionSpecification, lo: number, hi: number): ExpressionSpecification {
  return ['interpolate', ['linear'], value, lo, GREEN, (lo + hi) / 2, YELLOW, hi, RED];
}

export const RAMP_CSS = `linear-gradient(90deg, ${GREEN}, ${YELLOW}, ${RED})`;

/** Couleur d'une station : gris en rupture, sinon dégradé. */
export const stationColor = (lo: number, hi: number): ExpressionSpecification => [
  'case',
  ['==', ['get', 'r'], 1],
  GRAY,
  ramp(['get', 'p'], lo, hi),
];

/** Couleur d'un cluster : prix minimum de ses stations (gris si toutes en rupture). */
export const clusterColor = (lo: number, hi: number): ExpressionSpecification => [
  'case',
  ['>=', ['get', 'minP'], RUPTURE_PRICE],
  GRAY,
  ramp(['get', 'minP'], lo, hi),
];

const priceText = (prop: string): ExpressionSpecification => [
  'number-format',
  ['get', prop],
  { locale: 'fr-FR', 'min-fraction-digits': 3, 'max-fraction-digits': 3 },
];

/** Nuances du dégradé utilisées par les marqueurs (une image par nuance, cf. markerImage). */
const SHADES = 16;
const MARKER_PREFIX = 'marker|';

const hex = (c: string) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));

/** Couleur du dégradé pour `t` entre 0 (moins cher) et 1 (plus cher) : même calcul que `ramp`. */
export function rampColor(t: number): string {
  const [a, b, k] = t < 0.5 ? [hex(GREEN), hex(YELLOW), t * 2] : [hex(YELLOW), hex(RED), t * 2 - 1];
  return `rgb(${a.map((v, n) => Math.round(v + (b[n]! - v) * k)).join(', ')})`;
}

/** Nom de l'image d'une station : enseigne, nuance, ancienneté et prix, relus par parseMarker. */
export const markerImage = (lo: number, hi: number): ExpressionSpecification => [
  'concat',
  MARKER_PREFIX,
  ['get', 'b'],
  '|',
  ['case', ['==', ['get', 'r'], 1], '-', ['to-string', ['round', ['*', SHADES, ['max', 0, ['min', 1, ['/', ['-', ['get', 'p'], lo], hi - lo]]]]]]],
  '|',
  ['to-string', ['get', 's']],
  '|',
  ['case', ['==', ['get', 'r'], 1], 'rupture', priceText('p')],
];

export function parseMarker(id: string): MarkerSpec | null {
  if (!id.startsWith(MARKER_PREFIX)) return null;
  const [brand, shade, stale, label] = id.slice(MARKER_PREFIX.length).split('|');
  if (!brand || !shade || label === undefined) return null;
  return { brand, color: shade === '-' ? GRAY : rampColor(Number(shade) / SHADES), label, stale: stale === '1' };
}

/** Au-delà de ce zoom, les stations ne sont plus regroupées. */
export const CLUSTER_MAX_ZOOM = 8;

/** Zoom à partir duquel chaque marqueur montre l'enseigne et le prix (écrit dessous). */
export const LABEL_ZOOM = 11.5;

/** Rayon du marqueur détaillé : enseigne (disque de 20 px de rayon) entourée d'un anneau couleur prix. */
const DETAIL_RADIUS = MARKER.radius;

/** Couches dont la couleur ou l'image dépend de l'échelle de prix de la vue. */
export const DOT_LAYERS = ['stations', 'best-dots'];
export const MARKER_LAYERS = ['station-markers', 'best-markers'];

/**
 * Stations d'une source : simple point de loin, marqueur complet de près. Quand elles se
 * chevauchent, les moins chères sont dessinées devant (D50) ; les ruptures (RUPTURE_PRICE) derrière.
 */
function stationPair(dots: string, markers: string, source: string, minzoom: number): LayerSpecification[] {
  const cheapestOnTop: ExpressionSpecification = ['-', 0, ['get', 'p']];
  return [
    {
      id: dots,
      type: 'circle',
      source,
      filter: ['!', ['has', 'point_count']],
      minzoom,
      maxzoom: LABEL_ZOOM,
      layout: { 'circle-sort-key': cheapestOnTop },
      paint: {
        'circle-color': stationColor(0, 1),
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 3.5, 9, 5.5, 11, 7, LABEL_ZOOM, DETAIL_RADIUS],
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 5, 0.8, LABEL_ZOOM, 2],
        'circle-stroke-color': '#ffffff',
        // Prix de plus de 48 h : marqueur atténué (D7 / consigne « prix anciens signalés »).
        'circle-opacity': ['case', ['==', ['get', 's'], 1], 0.45, 1],
        'circle-stroke-opacity': ['case', ['==', ['get', 's'], 1], 0.6, 1],
      },
    },
    {
      // Images créées à la demande (cf. MapView).
      id: markers,
      type: 'symbol',
      source,
      filter: ['!', ['has', 'point_count']],
      minzoom: LABEL_ZOOM,
      layout: {
        'icon-image': markerImage(0, 1),
        'icon-anchor': 'top',
        'icon-offset': [0, -MARKER.cy],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'symbol-sort-key': cheapestOnTop,
      },
    },
  ];
}

export function stationLayers(): LayerSpecification[] {
  return [
    {
      id: 'near-fill',
      type: 'fill',
      source: NEAR_SOURCE,
      filter: ['!', ['has', 'kind']],
      paint: { 'fill-color': '#2b7bb9', 'fill-opacity': 0.06 },
    },
    {
      id: 'near-line',
      type: 'line',
      source: NEAR_SOURCE,
      filter: ['!', ['has', 'kind']],
      paint: { 'line-color': '#2b7bb9', 'line-width': 1.5, 'line-dasharray': [2, 2] },
    },
    {
      id: 'near-accuracy',
      type: 'fill',
      source: NEAR_SOURCE,
      filter: ['==', ['get', 'kind'], 'accuracy'],
      paint: { 'fill-color': '#1a73e8', 'fill-opacity': 0.15 },
    },
    {
      id: 'clusters',
      type: 'circle',
      source: SOURCE,
      filter: ['has', 'point_count'],
      paint: {
        'circle-color': clusterColor(0, 1),
        'circle-radius': ['step', ['get', 'point_count'], 15, 20, 18, 100, 22, 500, 27],
        'circle-stroke-width': 2,
        'circle-stroke-color': '#ffffff',
        'circle-opacity': 0.92,
      },
    },
    {
      id: 'cluster-label',
      type: 'symbol',
      source: SOURCE,
      filter: ['all', ['has', 'point_count'], ['<', ['get', 'minP'], RUPTURE_PRICE]],
      layout: {
        'text-field': priceText('minP'),
        'text-font': ['Noto Sans Bold'],
        'text-size': 11,
        'text-allow-overlap': true,
      },
      paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,0.45)', 'text-halo-width': 1 },
    },
    ...stationPair('stations', 'station-markers', SOURCE, 0),
    {
      // Anneau vert autour des 3 stations les moins chères de la vue (et des ex æquo),
      // par-dessus les autres stations ; elles y sont redessinées.
      id: 'best-ring',
      type: 'circle',
      source: BEST_SOURCE,
      minzoom: CLUSTER_MAX_ZOOM + 1,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 10, 11, 12, LABEL_ZOOM, DETAIL_RADIUS + 7],
        'circle-color': GREEN,
        'circle-opacity': 0.25,
        'circle-stroke-width': 2.5,
        'circle-stroke-color': GREEN,
      },
    },
    ...stationPair('best-dots', 'best-markers', BEST_SOURCE, CLUSTER_MAX_ZOOM + 1),
    {
      // « ★ Moins cher » au-dessus de la (ou des, à égalité) station la moins chère de la vue.
      id: 'best-tag',
      type: 'symbol',
      source: BEST_SOURCE,
      filter: ['==', ['get', 'star'], 1],
      minzoom: CLUSTER_MAX_ZOOM + 1,
      layout: {
        'icon-image': BEST_TAG,
        'icon-anchor': 'bottom',
        'icon-offset': ['interpolate', ['linear'], ['zoom'], 9, ['literal', [0, -9]], 11, ['literal', [0, -11]], LABEL_ZOOM, ['literal', [0, -DETAIL_RADIUS - 4]]],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    },
    {
      id: 'near-me',
      type: 'circle',
      source: NEAR_SOURCE,
      filter: ['==', ['get', 'kind'], 'me'],
      paint: { 'circle-color': '#1a73e8', 'circle-radius': 7, 'circle-stroke-width': 3, 'circle-stroke-color': '#ffffff' },
    },
  ];
}

/** Polygone approchant un cercle de `radiusKm` autour d'un point (pour « Autour de moi »). */
export function circlePolygon(lat: number, lon: number, radiusKm: number, steps = 64): GeoJSON.Feature<GeoJSON.Polygon> {
  const coords: [number, number][] = [];
  const dLat = radiusKm / 111.2;
  const dLon = dLat / Math.cos((lat * Math.PI) / 180);
  for (let k = 0; k <= steps; k++) {
    const a = (2 * Math.PI * k) / steps;
    coords.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [coords] } };
}
