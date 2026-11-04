import type { FuelCode } from '../shared/fuels';
import type { Hours } from '../shared/schema';

export interface PricePoint {
  /** €/L */
  price: number;
  /** epoch ms (null si la source ne donne pas d'heure par prix) */
  at: number | null;
}

export interface Rupture {
  type: 'temporaire' | 'definitive';
  since: number | null;
}

/** Station telle que sortie d'un parseur de source, avant enrichissement (marque, commune). */
export interface RawStation {
  id: number;
  lat: number;
  lon: number;
  addr: string;
  cp: string;
  city: string;
  highway: boolean;
  automate24: boolean;
  /** Codes administratifs quand la source les fournit. */
  depCode: string | null;
  regionCode: string | null;
  prices: Partial<Record<FuelCode, PricePoint>>;
  ruptures: Partial<Record<FuelCode, Rupture>>;
  hours: Hours | null;
  services: string[];
  /** Nom/enseigne fourni par la source elle-même (ES : Rótulo). */
  sourceName?: string;
  /** Carburants hors tuiles : [libellé, prix €/L ou €/kg] (ES). */
  other?: [string, number][];
  /** Commune fournie par la source (ES : IDMunicipio / Municipio). */
  sourceCommune?: { code: string; name: string };
}

/** Station prête à être publiée. */
export interface Station extends RawStation {
  brand: string;
  name: string | null;
  /** Département FR / province ES : zone de découpage des fichiers de détail. */
  zone: string;
  communeCode: string | null;
}

export interface SourceResult {
  stations: RawStation[];
  source: string;
  /** epoch ms de production du flux, si connue. */
  sourceAt: number | null;
  warnings: string[];
}
