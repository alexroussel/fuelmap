import { paths, type CountryCode, type DetailsFile, type HistoryFile, type TrendFile } from '../shared/schema';
import { loadJson } from './data';

/** Charge un fichier par zone une seule fois puis le garde en mémoire. */
function zoneLoader<T>(path: (country: CountryCode, zone: string) => string) {
  const cache = new Map<string, Promise<T>>();
  return (country: CountryCode, zone: string): Promise<T> => {
    const key = `${country}/${zone}`;
    let p = cache.get(key);
    if (!p) {
      // Dans la promesse : un code de zone refusé par `paths` devient un simple échec de chargement.
      p = Promise.resolve().then(() => loadJson<T>(path(country, zone)));
      p.catch(() => cache.delete(key)); // un échec réseau ne doit pas rester en cache
      cache.set(key, p);
    }
    return p;
  };
}

/** Détail des stations d'un département / d'une province. */
export const loadDetails = zoneLoader<DetailsFile>(paths.details);

/** Historique des prix d'un département / d'une province (D48). */
export const loadHistory = zoneLoader<HistoryFile>(paths.history);

const trends = new Map<CountryCode, Promise<TrendFile>>();

/** Prix moyen national jour par jour (D54), chargé une fois. */
export function loadTrend(country: CountryCode): Promise<TrendFile> {
  let p = trends.get(country);
  if (!p) {
    p = loadJson<TrendFile>(paths.trend(country));
    p.catch(() => trends.delete(country));
    trends.set(country, p);
  }
  return p;
}
