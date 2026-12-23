// Calculateur de plein (D52) : un volume donne un coût, un montant donne des litres.
import type { ZonesFile } from '../shared/schema';
import type { Selection } from './state';

export interface Fill {
  by: 'liters' | 'euros';
  /** Une valeur par mode : passer de l'un à l'autre ne perd pas la saisie. */
  liters: number;
  euros: number;
}

export const DEFAULT_FILL: Fill = { by: 'liters', liters: 50, euros: 50 };
export const MAX_FILL = 1000;

/** "42,5" -> 42.5 ; null si vide, nul, négatif, illisible ou au-delà de `max`. */
export function parseAmount(s: string, max = MAX_FILL): number | null {
  const v = s.trim().replace(',', '.');
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(v)) return null;
  const n = Number(v);
  return n > 0 && n <= max ? n : null;
}

/**
 * Ce qu'on obtient à ce prix : euros à payer pour un volume, litres pour un montant. Arrondi au
 * centième comme à l'affichage, pour que l'écart affiché soit bien la différence des deux.
 */
export const fillResult = (f: Fill, price: number): number => Math.round((f.by === 'liters' ? f.liters * price : f.euros / price) * 100) / 100;

/** Gain par rapport à un prix de référence, positif si `price` est plus avantageux (euros ou litres selon le mode). */
export function fillGain(f: Fill, price: number, ref: number): number {
  const d = fillResult(f, ref) - fillResult(f, price);
  return f.by === 'liters' ? d : -d;
}

const num = (v: number, min: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: min, maximumFractionDigits: 2, useGrouping: false });

/** "50 L" / "50 €" : la saisie. */
export const fillLabel = (f: Fill) => (f.by === 'liters' ? `${num(f.liters, 0)} L` : `${num(f.euros, 0)} €`);
/** "92,75 €" / "26,95 L" : un résultat ou un gain. */
export const fillValue = (f: Fill, v: number) => `${num(v, 2)} ${f.by === 'liters' ? '€' : 'L'}`;

/** "3,20 € de moins <ref>" ; `equal` quand l'écart s'arrondit à zéro. */
export function gapText(f: Fill, gain: number, equal: string, ref: string): string {
  if (Math.abs(gain) < 0.005) return equal;
  const less = (gain > 0) === (f.by === 'liters');
  return `${fillValue(f, Math.abs(gain))} de ${less ? 'moins' : 'plus'} ${ref}`;
}

/** "3,20 € de moins que la moyenne". */
export const gainText = (f: Fill, gain: number) => gapText(f, gain, 'au prix moyen', 'que la moyenne');

/** Zone sur laquelle porte la moyenne, telle qu'affichée : "France", "Tarn", "10 km autour de moi". */
export function zoneLabel(sel: Selection, z: ZonesFile): string {
  if (sel.mode === 'near') return `${sel.radiusKm} km autour de moi`;
  const list = sel.mode === 'region' ? z.regions : sel.mode === 'dep' ? z.deps : sel.mode === 'city' ? z.communes : null;
  const name = list?.find((x) => x[0] === sel.zone)?.[1];
  return name ?? (sel.country === 'ES' ? 'Espagne' : 'France');
}

const KEY = 'fuelmap:fill';

export function readFill(): Fill {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Fill> | null;
    const ok = (n: unknown): n is number => typeof n === 'number' && n > 0 && n <= MAX_FILL;
    return {
      by: v?.by === 'euros' ? 'euros' : 'liters',
      liters: ok(v?.liters) ? v.liters : DEFAULT_FILL.liters,
      euros: ok(v?.euros) ? v.euros : DEFAULT_FILL.euros,
    };
  } catch {
    return DEFAULT_FILL;
  }
}

export function saveFill(f: Fill): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(f));
  } catch {
    // Stockage indisponible : la saisie vaut pour la session.
  }
}
