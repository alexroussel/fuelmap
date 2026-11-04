/** Carburants affichés en tuiles. L'ordre est celui des colonnes des fichiers publiés : ne pas réordonner. */
export const TILE_FUELS = ['gazole', 'sp95', 'e10', 'sp98', 'e85', 'gplc'] as const;
export type FuelCode = (typeof TILE_FUELS)[number];

export interface FuelDef {
  code: FuelCode;
  /** Libellé de la tuile (étiquette européenne). */
  label: string;
  /** Nom court utilisé dans les flux officiels FR. */
  frName: string;
  color: string;
}

export const FUELS: Record<FuelCode, FuelDef> = {
  gazole: { code: 'gazole', label: 'Gazole B7', frName: 'Gazole', color: '#e3b505' },
  sp95: { code: 'sp95', label: 'SP95 E5', frName: 'SP95', color: '#2e9e44' },
  e10: { code: 'e10', label: 'SP95 E10', frName: 'E10', color: '#6cbf3f' },
  sp98: { code: 'sp98', label: 'SP98 E5', frName: 'SP98', color: '#11693a' },
  e85: { code: 'e85', label: 'E85', frName: 'E85', color: '#2b7bb9' },
  gplc: { code: 'gplc', label: 'GPLc', frName: 'GPLc', color: '#8a5fb0' },
};

const BY_FR_NAME = new Map(TILE_FUELS.map((c) => [FUELS[c].frName.toUpperCase(), c]));

/** "Gazole" / "SP95" / "E10" / "SP98" / "E85" / "GPLc" (flux FR) -> code tuile. */
export function fuelFromFrName(name: string): FuelCode | null {
  return BY_FR_NAME.get(name.trim().toUpperCase()) ?? null;
}

/** Prix plausibles en €/L. En dehors, la valeur est ignorée (erreur de saisie de la station). */
export const PRICE_MIN = 0.3;
export const PRICE_MAX = 4;
export function isPlausiblePrice(p: number): boolean {
  return Number.isFinite(p) && p >= PRICE_MIN && p <= PRICE_MAX;
}
