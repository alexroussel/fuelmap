// Filtres avancés (D53) : ouverture, autoroute, services.
import { FLAG_AUTOMATE_24, FLAG_HIGHWAY, type CountryCode, type DayHours } from '../shared/schema';
import { SERVICES } from '../shared/services';
import type { StationTable } from './data';
import { openState, stationNow } from './hours';

export interface Filters {
  /** On peut y faire le plein maintenant : station ouverte ou automate 24/24. */
  open: boolean;
  h24: boolean;
  road: 'all' | 'highway' | 'other';
  /** Identifiants de SERVICE_FILTERS ; la station doit tous les avoir. */
  services: string[];
}

export const NO_FILTERS: Filters = { open: false, h24: false, road: 'all', services: [] };

/** Services proposés ; un filtre peut regrouper plusieurs services du flux (l'un d'eux suffit). */
export const SERVICE_FILTERS: { id: string; label: string; any: string[] }[] = [
  { id: 'lavage', label: 'Lavage', any: ['lavage-auto', 'lavage-manuel'] },
  { id: 'gonflage', label: 'Gonflage', any: ['gonflage'] },
  { id: 'boutique', label: 'Boutique', any: ['boutique', 'boutique-na'] },
  { id: 'wc', label: 'Toilettes', any: ['wc'] },
  { id: 'ev', label: 'Bornes électriques', any: ['ev'] },
  { id: 'resto', label: 'Restauration', any: ['emporter', 'restaurant'] },
  { id: 'dab', label: 'Distributeur de billets', any: ['dab'] },
  { id: 'pl', label: 'Poids lourds', any: ['pl'] },
  { id: 'camping', label: 'Camping-cars', any: ['camping-car'] },
];

const maskOf = (ids: string[]) => ids.reduce((m, id) => m | (1 << SERVICES.findIndex((s) => s.id === id)), 0);
const MASKS = new Map(SERVICE_FILTERS.map((f) => [f.id, maskOf(f.any)]));
const CB24 = maskOf(['cb24']);

/** Le flux espagnol ne donne ni les services ni les autoroutes : ces filtres n'y sont pas appliqués. */
export const hasServices = (c: CountryCode) => c === 'FR';

export function activeCount(f: Filters, c: CountryCode): number {
  return Number(f.open) + Number(f.h24) + (hasServices(c) ? Number(f.road !== 'all') + f.services.length : 0);
}

const allDay = (d: DayHours) => Array.isArray(d) && d.some(([o, c]) => o === 0 && c >= 1439);

export interface Advanced {
  keep: (i: number) => boolean;
  /** « Ouvert maintenant » actif et rien ne permet de savoir : station masquée, mais comptée. */
  unknown: (i: number) => boolean;
}

export function advancedPredicate(t: StationTable, f: Filters, now: number): Advanced {
  const extra = hasServices(t.country);
  const masks = extra ? f.services.map((id) => MASKS.get(id) ?? 0) : [];
  const road = extra ? f.road : 'all';
  // Une évaluation par semaine distincte (≈ 1 700) plutôt que par station ; fuseau des Canaries à part.
  const states = (at: number) => (f.open ? t.schedules.map((days) => openState({ days }, at)) : []);
  const main = states(now);
  const shifted = t.zones.map((z) => stationNow(t.country, z, now) !== now);
  const canary = shifted.includes(true) ? states(now - 3600e3) : main;
  const full = f.h24 ? t.schedules.map((days) => days.length === 7 && days.every(allDay)) : [];

  const automate = (i: number) => (t.flags[i]! & FLAG_AUTOMATE_24) !== 0 || (t.services[i]! & CB24) !== 0;
  const state = (i: number) => (automate(i) ? 'open' : ((shifted[t.zone[i]!] ? canary : main)[t.hours[i]!] ?? 'unknown'));
  const others = (i: number) =>
    (road === 'all' || ((t.flags[i]! & FLAG_HIGHWAY) !== 0) === (road === 'highway')) &&
    masks.every((m) => (t.services[i]! & m) !== 0) &&
    (!f.h24 || automate(i) || full[t.hours[i]!] === true);
  return {
    keep: (i) => others(i) && (!f.open || state(i) === 'open'),
    unknown: (i) => f.open && others(i) && state(i) === 'unknown',
  };
}

// --- URL : ?filtres=ouvert,24h,autoroute,lavage

export function filtersToParam(f: Filters): string {
  return [f.open && 'ouvert', f.h24 && '24h', f.road === 'highway' && 'autoroute', f.road === 'other' && 'hors-autoroute', ...f.services].filter(Boolean).join(',');
}

export function filtersFromParam(s: string): Filters {
  const has = new Set(s.split(','));
  return {
    open: has.has('ouvert'),
    h24: has.has('24h'),
    road: has.has('autoroute') ? 'highway' : has.has('hors-autoroute') ? 'other' : 'all',
    services: SERVICE_FILTERS.map((x) => x.id).filter((id) => has.has(id)),
  };
}
