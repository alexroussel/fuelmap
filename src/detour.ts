// Rentabilité du détour (D55) : coût du plein, carburant brûlé pour y aller compris.
import type { StationTable } from './data';
import { distanceKm } from './filter';
import { gapText, type Fill } from './fill';
import type { Roads } from './route';

export interface Trip {
  /** Consommation du véhicule, en L/100 km. */
  use: number;
  /** Compter aussi le retour. */
  back: boolean;
}

export const DEFAULT_TRIP: Trip = { use: 6.5, back: false };
export const MAX_USE = 50;

/** Route / vol d'oiseau, quand la distance par la route n'a pas été demandée (D56). */
export const ROAD_FACTOR = 1.3;

export interface Detour {
  i: number;
  /** Kilomètres de route, retour compris s'il est compté. */
  km: number;
  /** Durée sans trafic, retour compris ; null si la distance est estimée. */
  min: number | null;
  /** Euros à payer (volume) ou litres restants (montant), trajet déduit. */
  result: number;
  /** Avantage sur la station la plus proche, dans l'unité de `result` ; positif = rentable. */
  gain: number;
}

export interface Detours {
  byStation: Map<number, Detour>;
  nearest: Detour;
  best: Detour;
  /** Distances par la route, et non estimées. */
  road: boolean;
}

const cents = (v: number) => Math.round(v * 100) / 100;

/**
 * Le carburant du trajet est compté au prix de la station, puisqu'on l'y rachète : pour un volume,
 * on paie ce volume plus le trajet ; pour un montant, le trajet est retiré des litres obtenus.
 */
export function tripResult(f: Fill, price: number, km: number, use: number): number {
  const burnt = (km * use) / 100;
  return cents(f.by === 'liters' ? (f.liters + burnt) * price : f.euros / price - burnt);
}

/** Détours des stations ayant un prix (ruptures exclues) ; null s'il n'y en a aucune. */
export function detours(t: StationTable, fi: number, indices: ArrayLike<number>, near: { lat: number; lon: number }, f: Fill, trip: Trip, roads: Roads | null = null): Detours | null {
  const bit = 1 << fi;
  const ways = trip.back ? 2 : 1;
  const all: Detour[] = [];
  for (let k = 0; k < indices.length; k++) {
    const i = indices[k]!;
    const price = t.price[fi]![i]!;
    if (Number.isNaN(price) || t.ruptTemp[i]! & bit) continue;
    const leg = roads?.legs.get(t.id[i]!);
    const km = (leg ? leg.km : distanceKm(near.lat, near.lon, t.lat[i]!, t.lon[i]!) * ROAD_FACTOR) * ways;
    all.push({ i, km, min: leg ? leg.min * ways : null, result: tripResult(f, price, km, trip.use), gain: 0 });
  }
  if (!all.length) return null;
  // Une distance estimée ne concourt pas contre des distances réelles.
  const routed = all.filter((d) => d.min !== null);
  const pool = routed.length ? routed : all;
  const nearest = pool.reduce((a, b) => (b.km < a.km ? b : a));
  for (const d of all) d.gain = cents(f.by === 'liters' ? nearest.result - d.result : d.result - nearest.result);
  // À égalité, la moins éloignée.
  const best = pool.reduce((a, b) => (b.gain > a.gain || (b.gain === a.gain && b.km < a.km) ? b : a));
  return { byStation: new Map(all.map((d) => [d.i, d])), nearest, best, road: routed.length > 0 };
}

/** "2,10 € de moins qu'à la plus proche". */
export const detourText = (f: Fill, gain: number) => gapText(f, gain, 'comme à la plus proche', "qu'à la plus proche");

/** "0,8 km" / "12 km". */
export const kmLabel = (km: number) => `${km < 9.95 ? km.toFixed(1).replace('.', ',') : Math.round(km)} km`;

/** "≈ 5,9 km" estimé ; "8,3 km, 12 min" par la route. */
export const tripLabel = (d: Detour) => (d.min === null ? `≈ ${kmLabel(d.km)}` : `${kmLabel(d.km)}, ${Math.max(1, Math.round(d.min))} min`);

const KEY = 'fuelmap:trip';

export function readTrip(): Trip {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Trip> | null;
    const ok = typeof v?.use === 'number' && v.use > 0 && v.use <= MAX_USE;
    return { use: ok ? v.use! : DEFAULT_TRIP.use, back: v?.back === true };
  } catch {
    return DEFAULT_TRIP;
  }
}

export function saveTrip(t: Trip): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(t));
  } catch {
    // Stockage indisponible : la saisie vaut pour la session.
  }
}
