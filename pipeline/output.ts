import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { TILE_FUELS } from '../shared/fuels';
import {
  FLAG_AUTOMATE_24,
  FLAG_HIGHWAY,
  SCHEMA_VERSION,
  paths,
  type CountryCode,
  type DetailsFile,
  type StationDetail,
  type StationsFile,
  type ZonesFile,
} from '../shared/schema';
import { encodeServices } from '../shared/services';
import { toEpochMinutes } from '../shared/time';
import type { Station } from './model';

const e5 = (x: number) => Math.round(x * 1e5);

/** Remplit `hours` et `schedules` du fichier principal depuis les fichiers de détail (D53). */
export function addSchedules(file: StationsFile, details: DetailsFile[]): void {
  const items = new Map(details.flatMap((d) => Object.entries(d.items)));
  const seen = new Map<string, number>();
  file.schedules = [];
  file.hours = file.id.map((id) => {
    const days = items.get(String(id))?.hours?.days;
    if (!days) return -1;
    const key = JSON.stringify(days);
    let k = seen.get(key);
    if (k === undefined) {
      seen.set(key, (k = seen.size));
      file.schedules!.push(days);
    }
    return k;
  });
}

export interface CountryOutput {
  stations: StationsFile;
  zones: ZonesFile;
  details: DetailsFile[];
  /** Libellés de services absents du catalogue (à ajouter dans shared/services.ts). */
  unknownServices: string[];
}

export interface ZoneRefs {
  regions: [string, string][];
  deps: [string, string, string][];
  /** Communes connues : code -> [nom, codeDépartement, lat, lon]. */
  communes: Map<string, [string, string, number, number]>;
}

/** Construit les fichiers compacts d'un pays (cf. shared/schema.ts). Les stations sont triées par id. */
export function buildCountryOutput(country: CountryCode, list: Station[], refs: ZoneRefs, generatedAt: string): CountryOutput {
  const stations = [...list].sort((a, b) => a.id - b.id);
  const brands = [...new Set(stations.map((s) => s.brand))].sort();
  const brandIdx = new Map(brands.map((b, i) => [b, i]));
  const zones = [...new Set(stations.map((s) => s.zone))].sort();
  const zoneIdx = new Map(zones.map((z, i) => [z, i]));

  const usedCommunes = [...new Set(stations.map((s) => s.communeCode).filter((c): c is string => !!c && refs.communes.has(c)))].sort();
  const communeIdx = new Map(usedCommunes.map((c, i) => [c, i]));

  const unknown = new Set<string>();
  const file: StationsFile = {
    schema: SCHEMA_VERSION,
    country,
    generatedAt,
    fuels: [...TILE_FUELS],
    brands,
    zones,
    id: [],
    lat: [],
    lon: [],
    brand: [],
    zone: [],
    commune: [],
    flags: [],
    services: [],
    price: TILE_FUELS.map(() => []),
    time: TILE_FUELS.map(() => []),
    ruptTemp: [],
    ruptDef: [],
  };
  const details = new Map<string, Record<string, StationDetail>>();

  for (const s of stations) {
    file.id.push(s.id);
    file.lat.push(e5(s.lat));
    file.lon.push(e5(s.lon));
    file.brand.push(brandIdx.get(s.brand)!);
    file.zone.push(zoneIdx.get(s.zone)!);
    file.commune.push(s.communeCode ? (communeIdx.get(s.communeCode) ?? -1) : -1);
    file.flags.push((s.highway ? FLAG_HIGHWAY : 0) | (s.automate24 ? FLAG_AUTOMATE_24 : 0));
    const svc = encodeServices(s.services);
    svc.unknown.forEach((u) => unknown.add(u));
    file.services.push(svc.mask);

    let rt = 0;
    let rd = 0;
    const rupt: StationDetail['rupt'] = {};
    TILE_FUELS.forEach((f, i) => {
      const p = s.prices[f];
      file.price[i]!.push(p ? Math.round(p.price * 1000) : 0);
      file.time[i]!.push(p?.at ? toEpochMinutes(p.at) : 0);
      const r = s.ruptures[f];
      if (r) {
        if (r.type === 'temporaire') rt |= 1 << i;
        else rd |= 1 << i;
        rupt[f] = [r.type === 'temporaire' ? 't' : 'd', r.since ? toEpochMinutes(r.since) : 0];
      }
    });
    file.ruptTemp.push(rt);
    file.ruptDef.push(rd);

    const d: StationDetail = { addr: s.addr, cp: s.cp, city: s.city };
    if (s.name) d.name = s.name;
    if (s.hours) d.hours = s.hours;
    if (s.other?.length) d.other = s.other.map(([label, price]) => [label, Math.round(price * 1000), 0]);
    if (rt || rd) d.rupt = rupt;
    let bucket = details.get(s.zone);
    if (!bucket) details.set(s.zone, (bucket = {}));
    bucket[String(s.id)] = d;
  }

  const usedDeps = new Set(zones);
  const usedRegions = new Set(refs.deps.filter((d) => usedDeps.has(d[0])).map((d) => d[2]));
  const zonesFile: ZonesFile = {
    schema: SCHEMA_VERSION,
    country,
    regions: refs.regions.filter((r) => usedRegions.has(r[0])),
    deps: refs.deps.filter((d) => usedDeps.has(d[0])),
    communes: usedCommunes.map((code) => {
      const [name, dep, lat, lon] = refs.communes.get(code)!;
      return [code, name, dep, e5(lat), e5(lon)];
    }),
  };

  const detailFiles = zones.map((zone) => ({ schema: SCHEMA_VERSION, country, zone, items: details.get(zone) ?? {} }));
  addSchedules(file, detailFiles);

  return {
    stations: file,
    zones: zonesFile,
    details: detailFiles,
    unknownServices: [...unknown],
  };
}

export async function writeJson(outDir: string, rel: string, data: unknown): Promise<number> {
  const file = join(outDir, rel);
  await mkdir(dirname(file), { recursive: true });
  const body = JSON.stringify(data);
  await writeFile(file, body);
  return body.length;
}

/** Remplace entièrement les fichiers d'un pays (les anciens fichiers de détail sont supprimés). */
export async function writeCountryOutput(outDir: string, out: CountryOutput): Promise<{ files: number; bytes: number }> {
  const c = out.stations.country;
  await rm(join(outDir, 'data', c.toLowerCase()), { recursive: true, force: true });
  let bytes = await writeJson(outDir, paths.stations(c), out.stations);
  bytes += await writeJson(outDir, paths.zones(c), out.zones);
  for (const d of out.details) bytes += await writeJson(outDir, paths.details(c, d.zone), d);
  return { files: 2 + out.details.length, bytes };
}
