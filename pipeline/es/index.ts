import { OTHER_BRAND, resolveBrand } from '../../shared/brands';
import { isSafeZone, type CountryMeta, type StationsFile } from '../../shared/schema';
import { fetchJson, errMsg } from '../lib/http';
import { log } from '../lib/log';
import type { Previous } from '../lib/previous';
import type { Station } from '../model';
import { buildCountryOutput, writeCountryOutput, type ZoneRefs } from '../output';
import { validateStations } from '../validate';
import { parseEsResponse, type EsResponse } from './parse';
import { ES_PROVINCES, ES_REGIONS } from './zones';

export const ES_BASE_URL = 'https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/';
export const ES_URL = `${ES_BASE_URL}EstacionesTerrestres/`;
const MIN_STATIONS_ES = 9000;
const forcedFailure = (process.env.CARBU_FORCE_FAIL ?? '').split(',').includes('es');

/**
 * Produit les fichiers ES. Le service du ministère a des coupures ponctuelles : 3 essais espacés,
 * puis republication de la dernière version valide (D8). Renvoie null si rien n'est publiable.
 */
export async function buildSpain(opts: { outDir: string; previous: Previous; generatedAt: string }): Promise<CountryMeta | null> {
  const prevStations = await opts.previous.stations('ES');
  const prevMeta = (await opts.previous.meta())?.countries.ES ?? null;
  const fetchedAt = new Date().toISOString();

  let parsed: ReturnType<typeof parseEsResponse> | null = null;
  try {
    if (forcedFailure) throw new Error('panne simulée (CARBU_FORCE_FAIL)');
    // `Accept: application/json` obligatoire (XML sinon). 12 Mo non compressés, ~6 s.
    const json = await fetchJson<EsResponse>(ES_URL, { label: 'ES ministère (EstacionesTerrestres)', timeoutMs: 120_000, attempts: 3, backoffMs: 10_000 });
    parsed = parseEsResponse(json);
    parsed.warnings.forEach((w) => log.info(`ES : ${w}`));
    const v = validateStations(parsed.stations, { minStations: MIN_STATIONS_ES, previousCount: prevStations?.id.length ?? null });
    if (!v.ok) {
      log.warn(`ES rejeté : ${v.errors.join(' ; ')}`);
      parsed = null;
    }
  } catch (e) {
    log.warn(`ES en échec : ${errMsg(e)}`);
  }

  if (!parsed) {
    log.error('ES : source indisponible, republication de la dernière version valide');
    if (!(await opts.previous.restoreCountry('ES'))) {
      log.error('ES : aucune publication précédente disponible, rien à publier');
      return null;
    }
    return {
      ...(prevMeta ?? { source: 'previous', sourceAt: null, fetchedAt, stations: prevStations?.id.length ?? 0, withPrice: 0, branded: 0 }),
      status: 'stale',
      note: `Service du ministère indisponible ; données obtenues le ${prevMeta?.fetchedAt ?? 'inconnu'}`,
    };
  }

  const stations = enrichSpain(parsed.stations, prevStations);
  const out = buildCountryOutput('ES', stations, spainRefs(stations), opts.generatedAt);
  const { files, bytes } = await writeCountryOutput(opts.outDir, out);
  const branded = stations.filter((s) => s.brand !== OTHER_BRAND).length;
  const withPrice = stations.filter((s) => Object.keys(s.prices).length > 0).length;
  log.info(
    `ES : ${stations.length} stations (${withPrice} avec prix), marque connue ${branded} (${((100 * branded) / stations.length).toFixed(1)} %), ` +
      `${files} fichiers, ${(bytes / 1e6).toFixed(2)} Mo`,
  );
  return {
    status: 'ok',
    source: 'minetur',
    sourceAt: parsed.sourceAt ? new Date(parsed.sourceAt).toISOString() : null,
    fetchedAt,
    stations: stations.length,
    withPrice,
    branded,
  };
}

/** Marque depuis le Rótulo ; zone = province (code validé, cf. isSafeZone). */
export function enrichSpain(raw: ReturnType<typeof parseEsResponse>['stations'], prev: StationsFile | null): Station[] {
  const prevBrand = new Map<number, string>();
  if (prev) prev.id.forEach((id, i) => prevBrand.set(id, prev.brands[prev.brand[i]!] ?? OTHER_BRAND));
  return raw.map((s) => {
    let brand = resolveBrand([s.sourceName]);
    if (brand === OTHER_BRAND && !s.sourceName) brand = prevBrand.get(s.id) ?? OTHER_BRAND;
    const zone = s.depCode && isSafeZone(s.depCode) ? s.depCode : '00';
    return { ...s, brand, name: s.sourceName ?? null, zone, communeCode: s.sourceCommune?.code ?? null };
  });
}

/** Régions, provinces, et municipios (centre = moyenne des stations, le flux ne donnant pas de centroïde). */
export function spainRefs(stations: Station[]): ZoneRefs {
  const acc = new Map<string, { name: string; dep: string; lat: number; lon: number; n: number }>();
  for (const s of stations) {
    const c = s.sourceCommune;
    if (!c) continue;
    const a = acc.get(c.code) ?? { name: c.name, dep: s.zone, lat: 0, lon: 0, n: 0 };
    a.lat += s.lat;
    a.lon += s.lon;
    a.n++;
    acc.set(c.code, a);
  }
  return {
    regions: ES_REGIONS,
    deps: ES_PROVINCES,
    communes: new Map([...acc].map(([code, a]) => [code, [a.name, a.dep, a.lat / a.n, a.lon / a.n]])),
  };
}
