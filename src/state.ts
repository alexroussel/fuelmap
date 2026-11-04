import { DEFAULT_BRANDS } from '../shared/brands';
import type { FuelCode } from '../shared/fuels';
import type { CountryCode } from '../shared/schema';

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
}

export const DEFAULT_SELECTION: Selection = {
  country: 'FR',
  mode: 'country',
  zone: null,
  fuel: 'gazole',
  brands: [...DEFAULT_BRANDS],
  near: null,
  radiusKm: 10,
};

/** Libellés des modes de zone, adaptés au pays (équivalents espagnols). */
export const MODE_LABELS: Record<CountryCode, Record<Exclude<ZoneMode, 'near'>, string>> = {
  FR: { country: 'Pays', region: 'Région', dep: 'Département', city: 'Ville' },
  ES: { country: 'País', region: 'Comunidad', dep: 'Provincia', city: 'Municipio' },
};
