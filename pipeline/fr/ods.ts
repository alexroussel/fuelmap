import { fetchJson, fetchRetry } from '../lib/http';
import type { SourceResult } from '../model';
import { ODS_DATASET, parseOdsRecords, type OdsRecord } from './ods-parse';

export { ODS_DATASET, parseOdsRecords, type OdsRecord };

/** Télécharge l'export complet (≈ 4,7 Mo gzip) et l'heure de traitement du jeu de données. */
export async function fetchOds(): Promise<SourceResult> {
  const res = await fetchRetry(`${ODS_DATASET}/exports/json`, {
    label: 'FR flux instantané (ODS JSON)',
    // fetch (undici) annonce gzip et décompresse de lui-même : 29 Mo bruts, ≈ 4,7 Mo transférés.
    headers: { Accept: 'application/json' },
    timeoutMs: 120_000,
  });
  const records = (await res.json()) as OdsRecord[];
  if (!Array.isArray(records)) throw new Error('FR ODS : réponse inattendue (pas un tableau)');

  // `data_processed` est un vrai horodatage UTC (contrairement aux `_maj`). Non bloquant.
  let sourceAt: number | null = null;
  try {
    const meta = await fetchJson<{ metas?: { default?: { data_processed?: string } } }>(ODS_DATASET, {
      label: 'FR métadonnées ODS',
      attempts: 2,
      timeoutMs: 20_000,
    });
    const t = Date.parse(meta.metas?.default?.data_processed ?? '');
    sourceAt = Number.isFinite(t) ? t : null;
  } catch {
    /* l'heure du flux restera inconnue */
  }

  const { stations, warnings } = parseOdsRecords(records);
  return { stations, source: 'ods-json', sourceAt, warnings };
}
