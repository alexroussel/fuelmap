import { paths, type CountryCode, type DetailsFile } from '../shared/schema';
import { loadJson } from './data';

const cache = new Map<string, Promise<DetailsFile>>();

/** Détail des stations d'un département / d'une province, chargé une fois puis gardé en mémoire. */
export function loadDetails(country: CountryCode, zone: string): Promise<DetailsFile> {
  const key = `${country}/${zone}`;
  let p = cache.get(key);
  if (!p) {
    // Dans la promesse : un code de zone refusé par paths.details devient un simple échec de chargement.
    p = Promise.resolve().then(() => loadJson<DetailsFile>(paths.details(country, zone)));
    p.catch(() => cache.delete(key)); // un échec réseau ne doit pas rester en cache
    cache.set(key, p);
  }
  return p;
}
