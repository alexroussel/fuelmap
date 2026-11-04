import { OTHER_BRAND, resolveBrand } from '../../shared/brands';
import { fold } from '../../shared/text';
import { cached, DAY } from '../lib/cache';
import { parseCsvObjects } from '../lib/csv';
import { errMsg, fetchBytes, fetchRetry } from '../lib/http';
import { log } from '../lib/log';

/** URL stable data.gouv (redirige vers la dernière version de la ressource, hebdomadaire). ODbL. */
export const REFERENTIEL_URL = 'https://www.data.gouv.fr/api/1/datasets/r/0207ded0-2d19-47af-b1a6-62915ec1b721';
export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const OVERPASS_QUERY = '[out:json][timeout:240];nwr["amenity"="fuel"]["ref:FR:prix-carburants"];out tags;';

export interface OsmTags {
  brand?: string;
  name?: string;
  operator?: string;
  'brand:wikidata'?: string;
}

export interface BrandSources {
  referentiel: Map<number, string>;
  osm: Map<number, OsmTags>;
  /** Marque de chaque station lors de la dernière publication (dernier recours). */
  previous: Map<number, string>;
}

export async function loadReferentiel(allowRefresh: boolean): Promise<Map<number, string>> {
  const { data } = await cached('fr-referentiel-enseignes.csv', { maxAgeMs: 7 * DAY, allowRefresh }, async () =>
    (await fetchBytes(REFERENTIEL_URL, { label: 'FR référentiel enseignes (data.gouv)', timeoutMs: 60_000 })).bytes,
  );
  const map = new Map<number, string>();
  for (const r of parseCsvObjects(data.toString('utf8'))) {
    const id = Number(r.id_station_officiel);
    const name = (r.nom_normalise ?? '').trim();
    if (id && name) map.set(id, name);
  }
  return map;
}

export async function loadOverpass(allowRefresh: boolean): Promise<Map<number, OsmTags>> {
  const { data } = await cached('fr-overpass-fuel.json', { maxAgeMs: 7 * DAY, allowRefresh }, async () => {
    const res = await fetchRetry(OVERPASS_URL, {
      label: 'FR OSM Overpass',
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(OVERPASS_QUERY)}`,
      timeoutMs: 300_000,
      attempts: 2,
      backoffMs: 30_000,
    });
    return new Uint8Array(await res.arrayBuffer());
  });
  const json = JSON.parse(data.toString('utf8')) as { elements?: { tags?: Record<string, string> }[] };
  const map = new Map<number, OsmTags>();
  for (const e of json.elements ?? []) {
    const t = e.tags ?? {};
    for (const ref of (t['ref:FR:prix-carburants'] ?? '').split(/[;,]/)) {
      const id = Number(ref.trim());
      if (id) map.set(id, { brand: t.brand, name: t.name, operator: t.operator, 'brand:wikidata': t['brand:wikidata'] });
    }
  }
  return map;
}

/**
 * Charge les sources de marques. Aucune n'est bloquante : en cas d'échec, on continue avec
 * ce qui est disponible (et en dernier recours, la marque de la publication précédente).
 */
export async function loadBrandSources(opts: { fast: boolean; previous: Map<number, string> }): Promise<BrandSources> {
  let referentiel = new Map<number, string>();
  let osm = new Map<number, OsmTags>();
  try {
    referentiel = await loadReferentiel(true);
  } catch (e) {
    log.warn(`référentiel enseignes indisponible : ${errMsg(e)}`);
  }
  try {
    // En mode --fast (premier `npm run dev`), Overpass (≈ 90 s) n'est utilisé que s'il est déjà en cache.
    osm = await loadOverpass(!opts.fast);
  } catch (e) {
    if (opts.fast) log.info('Overpass ignoré en mode rapide (pas encore en cache) — `npm run data` le récupère');
    else log.warn(`Overpass indisponible : ${errMsg(e)}`);
  }
  return { referentiel, osm, previous: opts.previous };
}

const GENERIC_NAMES = new Set(['INDEPENDANTE', 'INDEPENDANT', 'INDEPENDENT', 'STATION SERVICE', 'STATION', 'SANS ENSEIGNE']);

/** Marque + nom propre affichable d'une station FR. */
export function brandForStation(id: number, src: BrandSources): { brand: string; name: string | null } {
  const ref = src.referentiel.get(id);
  const osm = src.osm.get(id);
  let brand = resolveBrand([ref, osm?.brand, osm?.name, osm?.operator], osm?.['brand:wikidata']);
  if (brand === OTHER_BRAND && !ref && !osm) brand = src.previous.get(id) ?? OTHER_BRAND;
  const rawName = ref ?? osm?.name ?? null;
  const name = rawName && !GENERIC_NAMES.has(fold(rawName)) ? rawName : null;
  return { brand, name };
}
