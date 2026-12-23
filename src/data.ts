import type { FuelCode } from '../shared/fuels';
import { paths, type CountryCode, type DayHours, type Meta, type StationsFile } from '../shared/schema';

/** URL d'un fichier publié, relative à la page (fonctionne en sous-dossier GitHub Pages). */
const url = (rel: string) => new URL(rel, document.baseURI).href;

export async function loadJson<T>(rel: string): Promise<T> {
  const res = await fetch(url(rel), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${rel} : HTTP ${res.status}`);
  return (await res.json()) as T;
}

export const loadMeta = () => loadJson<Meta>(paths.meta);

/** Stations d'un pays décodées en tableaux typés (accès rapide pour la carte et les filtres). */
export interface StationTable {
  country: CountryCode;
  n: number;
  fuels: FuelCode[];
  brands: string[];
  zones: string[];
  id: Int32Array;
  lat: Float64Array;
  lon: Float64Array;
  brand: Uint16Array;
  zone: Uint16Array;
  commune: Int32Array;
  flags: Uint8Array;
  services: Uint32Array;
  /** prix en €/L, NaN si absent — une colonne par carburant */
  price: Float32Array[];
  /** epoch ms, 0 si inconnu */
  time: Float64Array[];
  ruptTemp: Uint8Array;
  ruptDef: Uint8Array;
  /** Index dans `schedules`, -1 si horaires inconnus. */
  hours: Int32Array;
  schedules: DayHours[][];
}

export function decodeStations(f: StationsFile): StationTable {
  const n = f.id.length;
  return {
    country: f.country,
    n,
    fuels: f.fuels,
    brands: f.brands,
    zones: f.zones,
    id: Int32Array.from(f.id),
    lat: Float64Array.from(f.lat, (v) => v / 1e5),
    lon: Float64Array.from(f.lon, (v) => v / 1e5),
    brand: Uint16Array.from(f.brand),
    zone: Uint16Array.from(f.zone),
    commune: Int32Array.from(f.commune),
    flags: Uint8Array.from(f.flags),
    services: Uint32Array.from(f.services),
    price: f.price.map((col) => Float32Array.from(col, (v) => (v ? v / 1000 : NaN))),
    time: f.time.map((col) => Float64Array.from(col, (v) => v * 60000)),
    ruptTemp: Uint8Array.from(f.ruptTemp),
    ruptDef: Uint8Array.from(f.ruptDef),
    hours: f.hours ? Int32Array.from(f.hours) : new Int32Array(n).fill(-1),
    schedules: f.schedules ?? [],
  };
}

export const loadStations = async (c: CountryCode) => decodeStations(await loadJson<StationsFile>(paths.stations(c)));
