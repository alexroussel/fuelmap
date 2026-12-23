// Distances par la route (D56), uniquement sur demande : la position (arrondie) part chez FOSSGIS.
import type { StationTable } from './data';
import { distanceKm } from './filter';

const TABLE_URL = 'https://routing.openstreetmap.de/routed-car/table/v1/driving/';
/** Le service accepte 100 points par demande, dont le départ. */
export const MAX_ROUTED = 99;
const NEAREST = 40;
/** Au-delà de ce déplacement, les distances calculées ne valent plus. */
const MOVED_KM = 0.2;
/** Conditions du service : une demande par seconde au plus. */
const MIN_INTERVAL_MS = 1100;
const TIMEOUT_MS = 25_000;

/**
 * Départ envoyé : 3 décimales, une centaine de mètres. Le choix et l'ordre des stations demandées ne
 * doivent dépendre que de ce point : triées ou coupées selon la position exacte, elles la trahiraient.
 */
export const roundPoint = (p: { lat: number; lon: number }) => ({ lat: Math.round(p.lat * 1000) / 1000, lon: Math.round(p.lon * 1000) / 1000 });
/** Ajouté au rayon autour du point arrondi pour couvrir toutes les stations du rayon exact. */
export const ROUND_MARGIN_KM = 0.1;

export interface Leg {
  km: number;
  min: number;
}

export interface Roads {
  country: string;
  from: { lat: number; lon: number };
  /** Aller simple par identifiant de station ; null = pas d'accès par la route. */
  legs: Map<number, Leg | null>;
}

/**
 * Stations à calculer : toutes si elles tiennent en une demande, sinon les plus proches et les moins
 * chères ; dans l'ordre des identifiants. `near` est le point arrondi. Ne dépend ni du volume ni de la consommation, pour ne pas redemander à chaque saisie.
 */
export function routeCandidates(t: StationTable, fi: number, indices: ArrayLike<number>, near: { lat: number; lon: number }): number[] {
  const bit = 1 << fi;
  const col = t.price[fi]!;
  const all = Array.from(indices)
    .filter((i) => !Number.isNaN(col[i]!) && !(t.ruptTemp[i]! & bit))
    .map((i) => ({ i, d: distanceKm(near.lat, near.lon, t.lat[i]!, t.lon[i]!) }))
    .sort((a, b) => a.d - b.d);
  const byId = (xs: { i: number }[]) => xs.map((x) => x.i).sort((a, b) => t.id[a]! - t.id[b]!);
  if (all.length <= MAX_ROUTED) return byId(all);
  const cheap = all.slice(NEAREST).sort((a, b) => col[a.i]! - col[b.i]! || a.d - b.d);
  return byId([...all.slice(0, NEAREST), ...cheap.slice(0, MAX_ROUTED - NEAREST)]);
}

/** Trajets connus pour ces stations, ou null s'il en manque ou si l'on s'est déplacé : on reste alors à l'estimation. */
export function roadsFor(r: Roads | null, t: StationTable, near: { lat: number; lon: number }, cands: number[]): Roads | null {
  if (!r || r.country !== t.country || distanceKm(r.from.lat, r.from.lon, near.lat, near.lon) > MOVED_KM) return null;
  return cands.length && cands.every((i) => r.legs.has(t.id[i]!)) ? r : null;
}

export function tableUrl(t: StationTable, near: { lat: number; lon: number }, cands: number[]): string {
  const points = [`${near.lon.toFixed(3)},${near.lat.toFixed(3)}`, ...cands.map((i) => `${t.lon[i]!.toFixed(5)},${t.lat[i]!.toFixed(5)}`)];
  return `${TABLE_URL}${points.join(';')}?sources=0&annotations=distance,duration`;
}

/** Réponse OSRM -> trajets ; refuse une réponse incomplète. */
export function parseTable(j: unknown, count: number): (Leg | null)[] {
  const r = j as { code?: string; distances?: (number | null)[][]; durations?: (number | null)[][] } | null;
  const km = r?.distances?.[0];
  const sec = r?.durations?.[0];
  if (r?.code !== 'Ok' || km?.length !== count + 1 || sec?.length !== count + 1) throw new Error('réponse inattendue');
  return km.slice(1).map((d, k) => {
    const s = sec[k + 1];
    return typeof d === 'number' && typeof s === 'number' ? { km: d / 1000, min: s / 60 } : null;
  });
}

let last = 0;

/** Distances et durées par la route depuis `near`. Lève une erreur lisible en cas d'échec. */
export async function loadRoads(t: StationTable, near: { lat: number; lon: number }, cands: number[]): Promise<Roads> {
  const wait = last + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(tableUrl(t, near, cands), { cache: 'no-store', credentials: 'omit', signal: ctl.signal });
    if (!res.ok) throw new Error(res.status === 429 ? 'trop de demandes, réessayez plus tard' : `HTTP ${res.status}`);
    const legs = parseTable(await res.json(), cands.length);
    return { country: t.country, from: { ...near }, legs: new Map(cands.map((i, k) => [t.id[i]!, legs[k]!])) };
  } catch (e) {
    if (ctl.signal.aborted) throw new Error('pas de réponse');
    throw e instanceof TypeError ? new Error('service injoignable') : e;
  } finally {
    clearTimeout(timer);
  }
}
