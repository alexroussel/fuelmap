import type { RawStation } from './model';

export interface ValidationRules {
  /** Nombre minimal absolu de stations (garde-fou contre un fichier tronqué). */
  minStations: number;
  /** Nombre de stations de la dernière publication valide, s'il est connu. */
  previousCount?: number | null;
  /** Part minimale du nombre précédent (défaut 0,8). */
  minRatioVsPrevious?: number;
  /** Part minimale de stations ayant au moins un prix (défaut 0,7). */
  minPricedRatio?: number;
  /** Instant de référence pour détecter des horodatages dans le futur (tests). */
  now?: number;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  withPrice: number;
}

/** Vérifie qu'un jeu de stations est publiable (DECISIONS.md D8). */
export function validateStations(stations: RawStation[], rules: ValidationRules): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const n = stations.length;
  const withPrice = stations.filter((s) => Object.keys(s.prices).length > 0).length;

  if (n < rules.minStations) errors.push(`${n} stations, minimum attendu ${rules.minStations}`);
  const prev = rules.previousCount;
  const ratio = rules.minRatioVsPrevious ?? 0.8;
  if (prev && n < prev * ratio) errors.push(`${n} stations contre ${prev} lors de la dernière publication (< ${ratio * 100} %)`);
  const pricedRatio = rules.minPricedRatio ?? 0.7;
  if (n && withPrice / n < pricedRatio)
    errors.push(`seulement ${((100 * withPrice) / n).toFixed(0)} % des stations ont un prix (< ${pricedRatio * 100} %)`);

  const ids = new Set<number>();
  let dupes = 0;
  for (const s of stations) {
    if (ids.has(s.id)) dupes++;
    ids.add(s.id);
  }
  if (dupes) errors.push(`${dupes} identifiant(s) en double`);

  // Garde-fou du fuseau horaire (D5) : beaucoup d'heures dans le futur = interprétation à revoir.
  const limit = (rules.now ?? Date.now()) + 15 * 60_000;
  let future = 0;
  for (const s of stations) for (const p of Object.values(s.prices)) if (p.at && p.at > limit) future++;
  if (future > 50) warnings.push(`${future} prix datés de plus de 15 min dans le futur : vérifier le fuseau horaire de la source`);

  return { ok: errors.length === 0, errors, warnings, withPrice };
}
