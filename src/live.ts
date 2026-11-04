import { ODS_DATASET, parseOdsRecords, type OdsRecord } from '../pipeline/fr/ods-parse';
import { TILE_FUELS } from '../shared/fuels';
import type { StationTable } from './data';

/** Au-delà, on demande de zoomer : la requête reste légère pour l'API publique (quota 50 000/jour/IP). */
export const LIVE_MAX_STATIONS = 3000;

const FIELDS = [
  'id',
  'geom',
  ...TILE_FUELS.flatMap((f) => [`${f}_prix`, `${f}_maj`, `${f}_rupture_type`, `${f}_rupture_debut`]),
  'carburants_rupture_temporaire',
  'carburants_rupture_definitive',
].join(',');

export interface LiveResult {
  table: StationTable;
  fetched: number;
  /** Stations dont au moins un prix ou une rupture a changé. */
  changed: number;
}

/** Nombre de stations du tableau dans l'emprise [ouest, sud, est, nord]. */
export function countInBounds(t: StationTable, [w, s, e, n]: [number, number, number, number]): number {
  let c = 0;
  for (let i = 0; i < t.n; i++) if (t.lon[i]! >= w && t.lon[i]! <= e && t.lat[i]! >= s && t.lat[i]! <= n) c++;
  return c;
}

/** Applique des enregistrements ODS au tableau (mutation) ; renvoie le nombre de stations modifiées. */
export function applyOdsRecords(t: StationTable, records: OdsRecord[]): number {
  const index = new Map<number, number>();
  for (let i = 0; i < t.n; i++) index.set(t.id[i]!, i);
  let changed = 0;
  for (const s of parseOdsRecords(records).stations) {
    const i = index.get(s.id);
    if (i === undefined) continue; // station apparue depuis la dernière génération : ignorée jusqu'au prochain run
    let diff = false;
    let rt = 0;
    let rd = 0;
    t.fuels.forEach((f, fi) => {
      const p = s.prices[f];
      const price = p ? p.price : NaN;
      const time = p?.at ?? 0;
      const old = t.price[fi]![i]!;
      if (Number.isNaN(price) !== Number.isNaN(old) || Math.abs(price - old) > 0.0005) diff = true;
      t.price[fi]![i] = price;
      t.time[fi]![i] = time;
      const r = s.ruptures[f];
      if (r?.type === 'temporaire') rt |= 1 << fi;
      if (r?.type === 'definitive') rd |= 1 << fi;
    });
    if (rt !== t.ruptTemp[i] || rd !== t.ruptDef[i]) diff = true;
    t.ruptTemp[i] = rt;
    t.ruptDef[i] = rd;
    if (diff) changed++;
  }
  return changed;
}

/**
 * Rafraîchit directement depuis l'API officielle les prix des stations FR de l'emprise.
 * Renvoie un nouvel objet tableau (mêmes colonnes, mises à jour) pour déclencher le rendu.
 */
export async function liveRefreshFr(t: StationTable, [w, s, e, n]: [number, number, number, number]): Promise<LiveResult> {
  const where = `in_bbox(geom,${s.toFixed(5)},${w.toFixed(5)},${n.toFixed(5)},${e.toFixed(5)})`;
  const url = `${ODS_DATASET}/exports/json?select=${encodeURIComponent(FIELDS)}&where=${encodeURIComponent(where)}`;
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`API officielle : HTTP ${res.status}`);
  const records = (await res.json()) as OdsRecord[];
  const changed = applyOdsRecords(t, records);
  return { table: { ...t }, fetched: records.length, changed };
}
