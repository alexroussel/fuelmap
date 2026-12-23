import { GeoJSONSource, Map as MlMap, NavigationControl, Popup, setWorkerUrl, type LayerSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { render, type VNode } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { StationTable } from '../data';
import { GREEN_SHARE, cheapest, priceStats, type PriceStats } from '../filter';
import { BEST_TAG, PIXEL_RATIO, drawBestTag, drawMarker, logoUrl } from './badges';
import { hiddenBy, panToShow, type Rect } from './viewport';
import {
  BEST_SOURCE,
  CLUSTER_MAX_ZOOM,
  DOT_LAYERS,
  MARKER_LAYERS,
  NEAR_SOURCE,
  RUPTURE_PRICE,
  SOURCE,
  circlePolygon,
  clusterColor,
  markerImage,
  parseMarker,
  stationColor,
  stationLayers,
} from './layers';

// MapLibre 6 charge son worker depuis un fichier séparé : on laisse Vite l'émettre et on lui donne l'URL.
setWorkerUrl(workerUrl);

const STYLE_LIGHT = 'https://tiles.openfreemap.org/styles/positron';
const STYLE_DARK = 'https://tiles.openfreemap.org/styles/dark';
const FRANCE: [number, number, number, number] = [-5.2, 41.3, 9.6, 51.2];
const STALE_MS = 48 * 3600e3;

export interface MapProps {
  table: StationTable;
  indices: Int32Array;
  fuelIndex: number;
  near: { lat: number; lon: number; radiusKm: number; accuracy: number | null } | null;
  /** Emprise à cadrer ; un nouvel objet déclenche le recadrage. */
  fit: { bounds: [number, number, number, number]; maxZoom?: number } | null;
  /** Marge (px) occupée par le panneau, pour cadrer la zone dans la partie visible. */
  padding: { top: number; right: number; bottom: number; left: number };
  dark: boolean;
  /** Statistiques de prix des stations visibles (bornes de la légende). */
  onVisibleStats: (s: PriceStats | null) => void;
  /** Contenu de la popup d'une station (composant Preact rendu dans la popup MapLibre). */
  renderPopup: (i: number) => VNode;
  /** Autres données lues par `renderPopup` : la popup ouverte est redessinée quand elles changent. */
  popupData: unknown;
  /** Station à centrer et ouvrir (depuis la liste) ; un nouvel objet déclenche l'action. */
  focus: { i: number } | null;
  /** Emprise visible [ouest, sud, est, nord], après chaque déplacement. */
  onView: (b: [number, number, number, number]) => void;
}

/** Propriétés lues par les expressions de layers.ts : indice, enseigne, prix, rupture, prix ancien. */
interface StationProps {
  i: number;
  b: string;
  p: number;
  r: 0 | 1;
  s: 0 | 1;
  /** Source « best » : porte l'étoile. */
  star?: 0 | 1;
}

/** Marqueurs gardés en mémoire (≈ 75 Ko chacun) ; au-delà, les plus anciens sont redessinés au besoin. */
const MAX_MARKERS = 1200;

function toGeoJson(t: StationTable, indices: ArrayLike<number>, fi: number): GeoJSON.FeatureCollection<GeoJSON.Point, StationProps> {
  const now = Date.now();
  const bit = 1 << fi;
  const price = t.price[fi]!;
  const time = t.time[fi]!;
  const features: GeoJSON.Feature<GeoJSON.Point, StationProps>[] = new Array(indices.length);
  for (let k = 0; k < indices.length; k++) {
    const i = indices[k]!;
    const rupture = (t.ruptTemp[i]! & bit) !== 0 || Number.isNaN(price[i]!);
    features[k] = {
      type: 'Feature',
      id: i,
      geometry: { type: 'Point', coordinates: [t.lon[i]!, t.lat[i]!] },
      properties: {
        i,
        b: t.brands[t.brand[i]!] ?? 'other',
        p: rupture ? RUPTURE_PRICE : price[i]!,
        r: rupture ? 1 : 0,
        s: !rupture && time[i]! > 0 && now - time[i]! > STALE_MS ? 1 : 0,
      },
    };
  }
  return { type: 'FeatureCollection', features };
}

/** Rectangle d'un élément dans le repère de la carte, ou null (absent ou vide). */
function rectIn(m: MlMap, node: Element | null | undefined): Rect | null {
  const el = node?.getBoundingClientRect();
  if (!el || el.width === 0 || el.height === 0) return null;
  const c = m.getContainer().getBoundingClientRect();
  return { left: el.left - c.left, top: el.top - c.top, right: el.right - c.left, bottom: el.bottom - c.top };
}

export function MapView(props: MapProps) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  // Les gestionnaires MapLibre sont posés une fois : ils lisent toujours les props courantes ici.
  const latest = useRef(props);
  latest.current = props;
  const ready = useRef(false);
  /** Échelle de prix des marqueurs affichés ; vide après un changement de style. */
  const scale = useRef('');
  const popup = useRef<{ popup: Popup; el: HTMLElement; i: number; country: string } | null>(null);

  const openPopup = (i: number) => {
    const m = map.current;
    if (!m) return;
    popup.current?.popup.remove();
    const el = document.createElement('div');
    render(latest.current.renderPopup(i), el);
    const { table: t } = latest.current;
    const p = new Popup({ maxWidth: '340px', focusAfterOpen: false })
      .setLngLat([t.lon[i]!, t.lat[i]!])
      .setDOMContent(el)
      .addTo(m);
    // La popup grandit quand on déplie une section : la carte se décale pour la garder visible.
    const show = () => {
      const box = rectIn(m, p.getElement());
      if (!box || !p.isOpen()) return;
      if (m.isMoving()) return void m.once('moveend', show);
      const { clientWidth: width, clientHeight: height } = m.getContainer();
      const [dx, dy] = panToShow(box, { width, height }, rectIn(m, document.querySelector('.panel')));
      if (dx || dy) m.panBy([dx, dy], { duration: 250 });
    };
    const ro = new ResizeObserver(show);
    ro.observe(el);
    p.on('close', () => {
      ro.disconnect();
      m.off('moveend', show);
      render(null, el);
      if (popup.current?.popup === p) popup.current = null;
    });
    popup.current = { popup: p, el, i, country: t.country };
  };

  /** Recalcule l'échelle de couleur sur les stations visibles (repli : toute la sélection). */
  const recolor = () => {
    const m = map.current;
    if (!m || !ready.current) return;
    const { table: t, indices, fuelIndex } = latest.current;
    const b = m.getBounds();
    // Moins chères et échelle calculées sur les stations à l'écran, hors de celles cachées
    // derrière le panneau.
    const panel = rectIn(m, document.querySelector('.panel'));
    const visible: number[] = [];
    for (let k = 0; k < indices.length; k++) {
      const i = indices[k]!;
      const lngLat: [number, number] = [t.lon[i]!, t.lat[i]!];
      if (b.contains(lngLat) && !(panel && hiddenBy(m.project(lngLat), panel))) visible.push(i);
    }
    const stats = priceStats(t, fuelIndex, visible) ?? priceStats(t, fuelIndex, indices);
    const lo = stats?.lo ?? 0;
    const hi = stats?.hi ?? 1;
    for (const layer of DOT_LAYERS) m.setPaintProperty(layer, 'circle-color', stationColor(lo, hi));
    // Changer d'image refait la mise en page des tuiles : seulement si l'échelle a bougé (au demi-centime).
    const round = (v: number) => Math.round(v * 200) / 200;
    const [mlo, mhi] = [round(lo), Math.max(round(hi), round(lo) + 0.005)];
    if (scale.current !== `${mlo}|${mhi}`) {
      scale.current = `${mlo}|${mhi}`;
      for (const layer of MARKER_LAYERS) m.setLayoutProperty(layer, 'icon-image', markerImage(mlo, mhi));
    }
    // Moins chères de la vue (sans repli sur toute la sélection : elles doivent être à l'écran).
    const best = cheapest(t, fuelIndex, visible, 3, 5, lo + (hi - lo) * GREEN_SHARE);
    const bestData = toGeoJson(t, best.map((x) => x.i), fuelIndex);
    best.forEach((x, k) => (bestData.features[k]!.properties.star = x.star ? 1 : 0));
    (m.getSource(BEST_SOURCE) as GeoJSONSource).setData(bestData);
    m.setPaintProperty('clusters', 'circle-color', clusterColor(lo, hi));
    latest.current.onVisibleStats(stats);
    latest.current.onView([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
  };

  const pushData = () => {
    const m = map.current;
    if (!m || !ready.current) return;
    const { table, indices, fuelIndex, near } = latest.current;
    (m.getSource(SOURCE) as GeoJSONSource).setData(toGeoJson(table, indices, fuelIndex));
    (m.getSource(NEAR_SOURCE) as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: near
        ? [
            circlePolygon(near.lat, near.lon, near.radiusKm),
            ...(near.accuracy ? [{ ...circlePolygon(near.lat, near.lon, near.accuracy / 1000, 48), properties: { kind: 'accuracy' } }] : []),
            { type: 'Feature', properties: { kind: 'me' }, geometry: { type: 'Point', coordinates: [near.lon, near.lat] } } as GeoJSON.Feature,
          ]
        : [],
    });
    recolor();
  };

  /** Sources et couches de l'application, à (re)poser après chaque chargement de style. */
  const addOverlay = () => {
    const m = map.current!;
    if (m.getSource(SOURCE)) return;
    m.addSource(NEAR_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    m.addSource(BEST_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    scale.current = '';
    if (!m.hasImage(BEST_TAG)) m.addImage(BEST_TAG, drawBestTag(), { pixelRatio: PIXEL_RATIO });
    m.addSource(SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      cluster: true,
      clusterMaxZoom: CLUSTER_MAX_ZOOM,
      clusterRadius: 42,
      clusterProperties: { minP: ['min', ['get', 'p']] },
    });
    for (const layer of stationLayers()) m.addLayer(layer as LayerSpecification);
    ready.current = true;
    pushData();
  };

  useEffect(() => {
    const m = new MlMap({
      container: container.current!,
      style: props.dark ? STYLE_DARK : STYLE_LIGHT,
      bounds: FRANCE,
      fitBoundsOptions: { padding: props.padding },
      attributionControl: { compact: true },
      maxPitch: 0,
      dragRotate: false,
    });
    map.current = m;
    if (import.meta.env.DEV) (window as unknown as { __map: MlMap }).__map = m;
    m.touchZoomRotate.disableRotation();
    m.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    m.on('style.load', addOverlay);
    // Marqueurs dessinés à la première utilisation (et redessinés après un changement de style).
    // MapLibre 6 attend que le résolveur ait ajouté l'image avant de placer le symbole. Le logo
    // d'une enseigne est chargé une fois ; en attendant, la pastille aux couleurs de la marque.
    const logos = new Map<string, HTMLImageElement | null>();
    const drawn = new Set<string>();
    const logoOf = (brand: string): HTMLImageElement | undefined => {
      const known = logos.get(brand);
      if (known !== undefined) return known ?? undefined;
      logos.set(brand, null);
      const url = logoUrl(brand);
      if (!url) return undefined;
      const img = new Image();
      img.onload = () => {
        logos.set(brand, img);
        for (const id of drawn) {
          const spec = parseMarker(id);
          if (spec?.brand === brand && m.hasImage(id)) m.updateImage(id, drawMarker(spec, img));
        }
      };
      img.src = url;
      return undefined;
    };
    m.setMissingStyleImageResolver((id) => {
      const spec = parseMarker(id);
      if (!spec) return;
      m.addImage(id, drawMarker(spec, logoOf(spec.brand)), { pixelRatio: PIXEL_RATIO });
      drawn.delete(id);
      drawn.add(id);
      // Les tuiles affichées gardent leur propre copie : retirer une vieille image est sans effet visible.
      for (const old of drawn) {
        if (drawn.size <= MAX_MARKERS) break;
        drawn.delete(old);
        if (m.hasImage(old)) m.removeImage(old);
      }
    });
    m.on('moveend', recolor);
    // Panneau ouvert, replié ou redimensionné : la partie visible de la carte change.
    const panel = document.querySelector('.panel');
    if (panel) {
      const ro = new ResizeObserver(() => recolor());
      ro.observe(panel);
      m.once('remove', () => ro.disconnect());
    }

    m.on('click', 'clusters', async (e) => {
      const f = e.features?.[0];
      if (!f) return;
      const zoom = await (m.getSource(SOURCE) as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id as number);
      m.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom });
    });
    const stations = ['stations', 'station-markers'];
    m.on('click', stations, (e) => {
      // Stations superposées : celle de devant, donc la moins chère.
      const f = e.features?.reduce((a, x) => ((x.properties.p as number) < (a.properties.p as number) ? x : a));
      if (f) openPopup(f.properties.i as number);
    });
    for (const layer of ['clusters', ...stations]) {
      m.on('mouseenter', layer, () => (m.getCanvas().style.cursor = 'pointer'));
      m.on('mouseleave', layer, () => (m.getCanvas().style.cursor = ''));
    }
    return () => {
      ready.current = false;
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(pushData, [props.table, props.indices, props.fuelIndex, props.near?.lat, props.near?.lon, props.near?.radiusKm, props.near?.accuracy]);

  // Popup ouverte : elle suit le carburant choisi et les prix rafraîchis en direct. Après un
  // changement de pays, son indice désigne une autre station : on la ferme.
  useEffect(() => {
    const open = popup.current;
    if (!open) return;
    if (open.country !== props.table.country) open.popup.remove();
    else render(props.renderPopup(open.i), open.el);
  }, [props.table, props.fuelIndex, props.popupData]);

  const styleUrl = useRef(props.dark ? STYLE_DARK : STYLE_LIGHT);
  useEffect(() => {
    const m = map.current;
    const url = props.dark ? STYLE_DARK : STYLE_LIGHT;
    if (!m || url === styleUrl.current) return;
    styleUrl.current = url;
    ready.current = false;
    // Sans diff : nos sources et couches sont reposées proprement par `style.load`.
    m.setStyle(url, { diff: false });
  }, [props.dark]);

  useEffect(() => {
    const m = map.current;
    if (!m || !props.fit) return;
    const [w, s, e, n] = props.fit.bounds;
    m.fitBounds([w, s, e, n], { padding: props.padding, maxZoom: props.fit.maxZoom ?? 13, duration: 600 });
  }, [props.fit]);

  useEffect(() => {
    const m = map.current;
    if (!m || !props.focus) return;
    const { i } = props.focus;
    const t = props.table;
    m.flyTo({ center: [t.lon[i]!, t.lat[i]!], zoom: Math.max(m.getZoom(), 14), padding: props.padding, duration: 700 });
    // Ouverte tout de suite : la popup suit la carte pendant l'animation (et ne dépend pas de
    // `moveend`, retardé quand l'onglet est en arrière-plan).
    openPopup(i);
  }, [props.focus]);

  return <div class="map" ref={container} />;
}
