import type { FuelCode } from '../../shared/fuels';

/**
 * Carburants espagnols -> tuiles (DECISIONS.md D14). Par ordre de priorité : pour E85, la colonne
 * « Gasolina 95 E85 » prime sur « Bioetanol » si les deux sont renseignées.
 */
export const ES_TILE_FIELDS: [FuelCode, string[]][] = [
  ['gazole', ['Precio Gasoleo A']],
  ['sp95', ['Precio Gasolina 95 E5']],
  ['e10', ['Precio Gasolina 95 E10']],
  ['sp98', ['Precio Gasolina 98 E5']],
  ['e85', ['Precio Gasolina 95 E85', 'Precio Bioetanol']],
  ['gplc', ['Precio Gases licuados del petróleo']],
];

/** Carburants sans tuile, affichés dans la popup : colonne source -> libellé. */
export const ES_OTHER_FIELDS: [string, string][] = [
  ['Precio Gasoleo Premium', 'Gazole premium (Gasóleo Premium)'],
  ['Precio Gasolina 95 E5 Premium', 'SP95 premium'],
  ['Precio Gasolina 98 E10', 'SP98 E10'],
  ['Precio Gasolina 95 E25', 'SP95 E25'],
  ['Precio Diésel Renovable', 'Diesel renouvelable (HVO)'],
  ['Precio Gasolina Renovable', 'Essence renouvelable'],
  ['Precio Biodiesel', 'Biodiesel'],
  ['Precio Gasoleo B', 'Gasóleo B (usage agricole / professionnel)'],
  ['Precio Gas Natural Comprimido', 'GNC (€/kg)'],
  ['Precio Gas Natural Licuado', 'GNL (€/kg)'],
  ['Precio Biogas Natural Comprimido', 'Biogaz comprimé (€/kg)'],
  ['Precio Biogas Natural Licuado', 'Biogaz liquéfié (€/kg)'],
  ['Precio Hidrogeno', 'Hydrogène (€/kg)'],
  ['Precio Adblue', 'AdBlue'],
];

/** "1,839" -> 1.839 ; "" -> null. */
export function esNumber(s: unknown): number | null {
  if (typeof s !== 'string' || !s.trim()) return null;
  const n = Number(s.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
