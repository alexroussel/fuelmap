import { OTHER_BRAND } from '../../shared/brands';
import { isSafeZone, type CountryMeta, type StationsFile } from '../../shared/schema';
import { errMsg } from '../lib/http';
import { log } from '../lib/log';
import type { Previous } from '../lib/previous';
import type { SourceResult, Station } from '../model';
import { buildCountryOutput, writeCountryOutput, type ZoneRefs } from '../output';
import { validateStations } from '../validate';
import { brandForStation, loadBrandSources } from './brands';
import { CommuneIndex, depFromCp, loadGeoRefs, type GeoRefs } from './communes';
import { fetchOds } from './ods';
import { fetchXmlFallback } from './xml';

const MIN_STATIONS_FR = 8000;

/** Marque et commune de chaque station dans la dernière publication (secours si une source manque). */
function previousLookups(prev: StationsFile | null) {
  const brand = new Map<number, string>();
  if (prev) prev.id.forEach((id, i) => brand.set(id, prev.brands[prev.brand[i]!] ?? OTHER_BRAND));
  return { brand };
}

// Pour tester les replis : CARBU_FORCE_FAIL=ods,xml simule la panne des sources listées.
const forcedFailures = new Set((process.env.CARBU_FORCE_FAIL ?? '').split(',').map((s) => s.trim()));

async function fetchValidated(previousCount: number | null): Promise<{ result: SourceResult; withPrice: number } | null> {
  const sources: [string, string, () => Promise<SourceResult>][] = [
    ['ods', 'flux JSON ODS', fetchOds],
    ['xml', 'XML roulez-eco', fetchXmlFallback],
  ];
  for (const [key, label, fetcher] of sources) {
    try {
      if (forcedFailures.has(key)) throw new Error('panne simulée (CARBU_FORCE_FAIL)');
      const result = await fetcher();
      const v = validateStations(result.stations, { minStations: MIN_STATIONS_FR, previousCount });
      v.warnings.forEach((w) => log.warn(`FR ${label} : ${w}`));
      result.warnings.forEach((w) => log.info(`FR ${label} : ${w}`));
      if (v.ok) return { result, withPrice: v.withPrice };
      log.warn(`FR ${label} rejeté : ${v.errors.join(' ; ')}`);
    } catch (e) {
      log.warn(`FR ${label} en échec : ${errMsg(e)}`);
    }
  }
  return null;
}

/**
 * Zone (département) d'une station : premier code valide parmi celui de la source, celui de la
 * commune rattachée et celui déduit du CP. Un code inattendu de la source (qui servirait de nom de
 * fichier) est ignoré, cf. isSafeZone.
 */
export function pickZone(sourceDep: string | null, communeDep: string | undefined, cp: string): string {
  return [sourceDep, communeDep, depFromCp(cp)].find((z): z is string => !!z && isSafeZone(z)) ?? '00';
}

function enrich(result: SourceResult, geo: GeoRefs | null, brands: Awaited<ReturnType<typeof loadBrandSources>>): Station[] {
  const index = geo ? new CommuneIndex(geo.communes) : null;
  return result.stations.map((s) => {
    const commune = index?.match(s) ?? null;
    const { brand, name } = brandForStation(s.id, brands);
    const zone = pickZone(s.depCode, commune?.dep, s.cp);
    return { ...s, brand, name, zone, communeCode: commune?.code ?? null, regionCode: s.regionCode ?? commune?.region ?? null };
  });
}

/**
 * Produit les fichiers FR dans `outDir`. Ordre de repli : JSON ODS -> XML roulez-eco ->
 * republication de la dernière version valide. Renvoie null seulement si rien n'a pu être publié.
 */
export async function buildFrance(opts: { outDir: string; previous: Previous; fast: boolean; generatedAt: string }): Promise<CountryMeta | null> {
  const prevStations = await opts.previous.stations('FR');
  const prevMeta = (await opts.previous.meta())?.countries.FR ?? null;
  const fetchedAt = new Date().toISOString();

  const got = await fetchValidated(prevStations?.id.length ?? null);
  if (!got) {
    log.error('FR : toutes les sources sont en échec, republication de la dernière version valide');
    if (!(await opts.previous.restoreCountry('FR'))) {
      log.error('FR : aucune publication précédente disponible, rien à publier');
      return null;
    }
    return {
      ...(prevMeta ?? { source: 'previous', sourceAt: null, fetchedAt, stations: prevStations?.id.length ?? 0, withPrice: 0, branded: 0 }),
      status: 'stale',
      note: `Sources indisponibles ; données obtenues le ${prevMeta?.fetchedAt ?? 'inconnu'}`,
    };
  }

  const prev = previousLookups(prevStations);
  const brands = await loadBrandSources({ fast: opts.fast, previous: prev.brand });
  log.info(`FR marques : référentiel ${brands.referentiel.size}, OSM ${brands.osm.size}`);

  let geo: GeoRefs | null = null;
  try {
    geo = await loadGeoRefs();
  } catch (e) {
    log.warn(`FR API Géo indisponible (${errMsg(e)}) : communes non rattachées`);
  }

  const stations = enrich(got.result, geo, brands);
  const refs: ZoneRefs = {
    regions: geo?.regions ?? [],
    deps: geo?.deps ?? [],
    communes: new Map((geo?.communes ?? []).map((c) => [c.code, [c.name, c.dep, c.lat, c.lon]])),
  };
  const out = buildCountryOutput('FR', stations, refs, opts.generatedAt);
  if (out.unknownServices.length) log.warn(`FR services inconnus (à ajouter dans shared/services.ts) : ${out.unknownServices.join(' | ')}`);
  const { files, bytes } = await writeCountryOutput(opts.outDir, out);

  const branded = stations.filter((s) => s.brand !== OTHER_BRAND).length;
  const withCommune = stations.filter((s) => s.communeCode).length;
  log.info(
    `FR : ${stations.length} stations (${got.withPrice} avec prix), marque connue ${branded} (${((100 * branded) / stations.length).toFixed(1)} %), ` +
      `commune ${withCommune} (${((100 * withCommune) / stations.length).toFixed(1)} %), ${files} fichiers, ${(bytes / 1e6).toFixed(2)} Mo`,
  );

  return {
    status: got.result.source === 'ods-json' ? 'ok' : 'fallback',
    source: got.result.source,
    sourceAt: got.result.sourceAt ? new Date(got.result.sourceAt).toISOString() : null,
    fetchedAt,
    stations: stations.length,
    withPrice: got.withPrice,
    branded,
    ...(got.result.source !== 'ods-json' ? { note: got.result.warnings.join(' ; ') } : {}),
  };
}
