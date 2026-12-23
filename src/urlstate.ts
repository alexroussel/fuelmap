import { TILE_FUELS, type FuelCode } from '../shared/fuels';
import type { CountryCode } from '../shared/schema';
import { filtersFromParam, filtersToParam } from './advanced';
import { DEFAULT_SELECTION, defaultBrands, type Selection, type ZoneMode } from './state';

/**
 * Sélection <-> paramètres d'URL (partage, favoris) :
 *   ?pays=FR&zone=dep:38&carburant=gazole&marques=total,elan  (marques=toutes pour toutes)
 * La position « Autour de moi » n'est JAMAIS mise dans l'URL (donnée personnelle, et une
 * URL partagée ne doit pas révéler où l'on est) : seul le rayon est mémorisé.
 */
const MODES: ZoneMode[] = ['country', 'region', 'dep', 'city', 'near'];
const COUNTRIES: CountryCode[] = ['FR', 'ES'];

export function toQuery(sel: Selection): string {
  const q = new URLSearchParams();
  if (sel.country !== DEFAULT_SELECTION.country) q.set('pays', sel.country);
  if (sel.mode !== 'country' && sel.mode !== 'near') q.set('zone', sel.zone ? `${sel.mode}:${sel.zone}` : sel.mode);
  if (sel.fuel !== DEFAULT_SELECTION.fuel) q.set('carburant', sel.fuel);
  const enc = (b: string[] | 'all') => (b === 'all' ? 'toutes' : b.join(','));
  if (enc(sel.brands) !== enc(defaultBrands(sel.country))) q.set('marques', enc(sel.brands));
  if (sel.radiusKm !== DEFAULT_SELECTION.radiusKm) q.set('rayon', String(sel.radiusKm));
  const filters = filtersToParam(sel.filters);
  if (filters) q.set('filtres', filters);
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** Applique les paramètres reconnus sur `base` ; les valeurs invalides sont ignorées. */
export function fromQuery(search: string, base: Selection = DEFAULT_SELECTION): Selection {
  const q = new URLSearchParams(search);
  const sel: Selection = { ...base, near: null };
  if (sel.mode === 'near') sel.mode = 'country';
  const pays = q.get('pays')?.toUpperCase() as CountryCode | undefined;
  if (pays && COUNTRIES.includes(pays)) sel.country = pays;
  const zone = q.get('zone');
  if (zone) {
    const [mode, code] = zone.split(':') as [ZoneMode, string | undefined];
    if (MODES.includes(mode) && mode !== 'near') {
      sel.mode = mode;
      sel.zone = code || null;
    }
  }
  const fuel = q.get('carburant') as FuelCode | null;
  if (fuel && (TILE_FUELS as readonly string[]).includes(fuel)) sel.fuel = fuel;
  const marques = q.get('marques');
  if (marques === 'toutes') sel.brands = 'all';
  else if (marques !== null) sel.brands = marques.split(',').filter(Boolean);
  // Sans paramètre : marques par défaut du pays (sauf si la sélection mémorisée est déjà de ce pays).
  else if (sel.country !== base.country) sel.brands = defaultBrands(sel.country);
  // Un lien sans filtre n'hérite pas des filtres mémorisés : ils masqueraient des stations sans raison visible.
  sel.filters = filtersFromParam(q.get('filtres') ?? '');
  const r = Number(q.get('rayon'));
  if (r >= 1 && r <= 50) sel.radiusKm = Math.round(r);
  return sel;
}

const STORAGE_KEY = 'carburants.selection';

/** Sélection initiale : l'URL prime (lien partagé), sinon la dernière sélection mémorisée. */
export function initialSelection(): Selection {
  let base = DEFAULT_SELECTION;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) base = fromQuery(saved);
  } catch {
    /* stockage indisponible (navigation privée…) */
  }
  return location.search ? fromQuery(location.search, base) : base;
}

export function persistSelection(sel: Selection): void {
  const query = toQuery(sel);
  try {
    localStorage.setItem(STORAGE_KEY, query);
  } catch {
    /* ignoré */
  }
  if (query !== location.search) history.replaceState(null, '', `${location.pathname}${query}${location.hash}`);
}
