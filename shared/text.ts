/**
 * Repli d'une chaîne pour les comparaisons : sans accents, majuscules,
 * toute ponctuation remplacée par un espace, espaces fusionnés.
 *   "E.Leclerc"              -> "E LECLERC"
 *   "BP OIL ESPAÑA, S.A.U."  -> "BP OIL ESPANA S A U"
 */
export function fold(s: string | null | undefined): string {
  if (!s) return '';
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}
