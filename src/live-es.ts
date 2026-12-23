// Prix espagnols lus directement auprès du ministère par le navigateur (D51) : ses serveurs
// n'acceptent pas les connexions de GitHub Actions, les prix publiés peuvent donc être anciens.
import { ES_BASE_URL, ES_PRODUCTS, esNumber } from '../pipeline/es/fuels';
import { parseEsDate, parseEsResponse, type EsResponse } from '../pipeline/es/parse';
import { isPlausiblePrice, type FuelCode } from '../shared/fuels';
import type { StationTable } from './data';

/**
 * Ce qui se télécharge en une fois : une province (tous carburants, 0,1 à 1 Mo) ou un carburant
 * dans tout le pays (jusqu'à 4,3 Mo). Le fichier complet fait 12 Mo, non compressés.
 */
export type EsUnit = `prov:${string}` | `fuel:${FuelCode}`;

/** Au-delà, un carburant pour tout le pays est plus léger que les provinces une à une. */
export const MAX_PROVINCES = 6;
/** Durée de validité d'une lecture, et délai avant un nouvel essai automatique après un échec. */
export const ES_TTL_MS = 30 * 60e3;
export const ES_RETRY_MS = 2 * 60e3;

/** Autres carburants (hors tuiles) lus en direct : id -> [libellé, prix en millièmes, 0]. */
const others = new Map<number, [string, number, number][]>();
export const liveOthers = (id: number) => others.get(id);

/** Le flux n'a qu'une heure pour tous les prix : elle est recopiée sur chacun, pour repérer les anciens. */
export function stampTimes(t: StationTable, at: number): void {
  t.price.forEach((col, fi) => col.forEach((p, i) => (t.time[fi]![i] = Number.isNaN(p) ? 0 : at)));
}

/** Heure du plus ancien prix affiché ; null si aucun. */
export function oldestPrice(t: StationTable, fi: number, indices: ArrayLike<number>): number | null {
  let min = Infinity;
  for (let k = 0; k < indices.length; k++) {
    const at = t.time[fi]![indices[k]!]!;
    if (at > 0 && at < min) min = at;
  }
  return Number.isFinite(min) ? min : null;
}

/** Lectures nécessaires pour les stations retenues : toute la sélection, et le détail de la vue. */
export function esUnits(t: StationTable, indices: ArrayLike<number>, fuel: FuelCode, [w, s, e, n]: [number, number, number, number], light = false): EsUnit[] {
  const all = new Set<string>();
  const view = new Set<string>();
  for (let k = 0; k < indices.length; k++) {
    const i = indices[k]!;
    const zone = t.zones[t.zone[i]!]!;
    all.add(zone);
    if (t.lon[i]! >= w && t.lon[i]! <= e && t.lat[i]! >= s && t.lat[i]! <= n) view.add(zone);
  }
  const provinces = (z: Set<string>): EsUnit[] => [...z].map((p) => `prov:${p}` as const);
  if (all.size <= MAX_PROVINCES) return provinces(all);
  return [...(light ? [] : [`fuel:${fuel}` as const]), ...(view.size <= MAX_PROVINCES ? provinces(view) : [])];
}

function setPrice(t: StationTable, fi: number, i: number, price: number, at: number): boolean {
  const old = t.price[fi]![i]!;
  t.price[fi]![i] = price;
  t.time[fi]![i] = Number.isNaN(price) ? 0 : at;
  return Number.isNaN(price) !== Number.isNaN(old) || Math.abs(price - old) > 0.0005;
}

/** Une réponse tronquée effacerait des stations de la carte : refusée. */
function checkCount(got: number, known: number): void {
  if (got < known / 2) throw new Error(`réponse incomplète (${got} stations, ${known} attendues)`);
}

/** Applique une province ; une station absente de la réponse n'est plus en vente libre ou a fermé. */
export function applyProvince(t: StationTable, province: string, json: EsResponse, now = Date.now()): number {
  const { stations, sourceAt } = parseEsResponse(json);
  const zi = t.zones.indexOf(province);
  const byId = new Map(stations.map((s) => [s.id, s]));
  const rows: number[] = [];
  for (let i = 0; i < t.n; i++) if (t.zone[i] === zi) rows.push(i);
  checkCount(stations.length, rows.length);
  let changed = 0;
  for (const i of rows) {
    const s = byId.get(t.id[i]!);
    let diff = false;
    t.fuels.forEach((f, fi) => {
      if (setPrice(t, fi, i, s?.prices[f]?.price ?? NaN, sourceAt ?? now)) diff = true;
    });
    others.set(t.id[i]!, (s?.other ?? []).map(([label, p]) => [label, Math.round(p * 1000), 0]));
    if (diff) changed++;
  }
  return changed;
}

/** Applique un carburant à tout le pays ; `answers` : une réponse par produit, par priorité. */
export function applyFuel(t: StationTable, fuel: FuelCode, answers: EsResponse[], now = Date.now()): number {
  const fi = t.fuels.indexOf(fuel);
  const prices = new Map<number, number>();
  for (const a of answers) {
    // Un produit vendu nulle part répond une liste vide ; toute autre forme est une erreur.
    if (!Array.isArray(a.ListaEESSPrecio)) throw new Error('réponse inattendue');
    for (const r of a.ListaEESSPrecio) {
      const p = esNumber(r.PrecioProducto);
      const id = Number(r.IDEESS);
      if (p !== null && isPlausiblePrice(p) && !prices.has(id)) prices.set(id, p);
    }
  }
  checkCount(prices.size, t.price[fi]!.reduce((c, p) => c + (Number.isNaN(p) ? 0 : 1), 0));
  const at = parseEsDate(answers[0]?.Fecha) ?? now;
  let changed = 0;
  for (let i = 0; i < t.n; i++) if (setPrice(t, fi, i, prices.get(t.id[i]!) ?? NaN, at)) changed++;
  return changed;
}

async function get(path: string): Promise<EsResponse> {
  const res = await fetch(`${ES_BASE_URL}EstacionesTerrestres/${path}`, {
    headers: { Accept: 'application/json' }, // XML sinon
    cache: 'no-store',
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`ministère espagnol : HTTP ${res.status}`);
  return (await res.json()) as EsResponse;
}

/** Télécharge une unité et l'applique au tableau (mutation) ; renvoie le nombre de stations modifiées. */
export async function loadUnit(t: StationTable, unit: EsUnit): Promise<number> {
  const key = unit.slice(5);
  if (unit.startsWith('prov:')) return applyProvince(t, key, await get(`FiltroProvincia/${key}`));
  const fuel = key as FuelCode;
  return applyFuel(t, fuel, await Promise.all((ES_PRODUCTS[fuel] ?? []).map((p) => get(`FiltroProducto/${p}`))));
}
