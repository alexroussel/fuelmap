import type { FuelCode } from '../shared/fuels';
import type { CountryCode } from '../shared/schema';
import { NO_FILTERS, type Filters } from './advanced';

/** Mode de zone du panneau. "near" = « Autour de moi ». */
export type ZoneMode = 'country' | 'region' | 'dep' | 'city' | 'near';

export interface Selection {
  country: CountryCode;
  mode: ZoneMode;
  /** Code de la zone choisie (région, département, commune) ; null = pas encore choisie. */
  zone: string | null;
  fuel: FuelCode;
  /** Marques cochées, ou "all" pour toutes les marques. */
  brands: string[] | 'all';
  near: { lat: number; lon: number } | null;
  radiusKm: number;
  filters: Filters;
}

/**
 * Marques cochées par défaut : toutes les enseignes, en France comme en Espagne (choix utilisateur,
 * DECISIONS.md D38 et D44). Le paramètre pays reste pour pouvoir différencier plus tard.
 */
export function defaultBrands(_country: CountryCode): string[] | 'all' {
  return 'all';
}

export const DEFAULT_SELECTION: Selection = {
  country: 'FR',
  mode: 'country',
  zone: null,
  fuel: 'gazole',
  brands: defaultBrands('FR'),
  near: null,
  radiusKm: 10,
  filters: NO_FILTERS,
};

/** Libellés des modes de zone, adaptés au pays (équivalents espagnols des régions / départements / villes). */
export const MODE_LABELS: Record<CountryCode, Record<Exclude<ZoneMode, 'near'>, string>> = {
  FR: { country: 'Pays', region: 'Région', dep: 'Département', city: 'Ville' },
  ES: { country: 'Pays', region: 'Comunidad', dep: 'Provincia', city: 'Municipio' },
};

/** Textes d'aide du champ de recherche, par pays et par mode. */
export const SEARCH_PLACEHOLDERS: Record<CountryCode, Record<'region' | 'dep' | 'city', string>> = {
  FR: { region: 'Rechercher une région…', dep: 'Département (nom ou numéro)…', city: 'Rechercher une ville…' },
  ES: { region: 'Communauté autonome…', dep: 'Province (nom ou numéro)…', city: 'Rechercher un municipio…' },
};

/** Cadrage du mode Pays (l'Espagne sans les Canaries, sinon la péninsule paraît minuscule). */
export const COUNTRY_BOUNDS: Record<CountryCode, [number, number, number, number]> = {
  FR: [-5.2, 41.3, 9.6, 51.2],
  ES: [-9.6, 35.9, 4.4, 43.9],
};
