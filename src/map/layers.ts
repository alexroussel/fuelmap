import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl';
import { BADGE_PREFIX } from './badges';

export const SOURCE = 'stations';
export const NEAR_SOURCE = 'near';

/** Valeur de `p` pour une station en rupture : hors échelle, ignorée par le minimum des clusters. */
export const RUPTURE_PRICE = 99;

const GREEN = '#1a9850';
const YELLOW = '#f2c12e';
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

/** Zoom à partir duquel chaque marqueur montre l'enseigne et le prix (écrit dessous). */
export const LABEL_ZOOM = 11.5;

/** Rayon du marqueur détaillé : enseigne (disque de 20 px de rayon) entourée d'un anneau couleur prix. */
const DETAIL_RADIUS = 23;

export function stationLayers(dark = false): LayerSpecification[] {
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
    {
      id: 'stations',
      type: 'circle',
      source: SOURCE,
      filter: ['!', ['has', 'point_count']],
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
      // Pastille de l'enseigne au centre du marqueur (images créées à la demande, cf. MapView).
      id: 'station-logo',
      type: 'symbol',
      source: SOURCE,
      filter: ['!', ['has', 'point_count']],
      minzoom: LABEL_ZOOM,
      layout: {
        'icon-image': ['concat', BADGE_PREFIX, ['get', 'b']],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': ['case', ['==', ['get', 's'], 1], 0.55, 1] },
    },
    {
      // Prix sous le marqueur. Quand les étiquettes se chevauchent, les moins chères passent
      // en priorité (les autres réapparaissent en zoomant) ; le marqueur garde la couleur du prix.
      id: 'station-label',
      type: 'symbol',
      source: SOURCE,
      filter: ['!', ['has', 'point_count']],
      minzoom: LABEL_ZOOM,
      layout: {
        'text-field': ['case', ['==', ['get', 'r'], 1], 'rupture', priceText('p')],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['case', ['==', ['get', 'r'], 1], 11, 14],
        'text-anchor': 'top',
        'text-offset': [0, 1.8],
        'text-padding': 1,
        'symbol-sort-key': ['get', 'p'],
      },
      paint: {
        'text-color': ['case', ['==', ['get', 'r'], 1], GRAY, dark ? '#f4f6f8' : '#15191e'],
        'text-halo-color': dark ? 'rgba(0,0,0,0.85)' : 'rgba(255,255,255,0.95)',
        'text-halo-width': 2,
        'text-opacity': ['case', ['==', ['get', 's'], 1], 0.6, 1],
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
