import { TILE_FUELS } from '../../shared/fuels';
import { DAY_MS } from '../../shared/history';
import { HISTORY_DAYS } from '../../shared/schema';
import { errMsg, fetchJson } from '../lib/http';
import { log } from '../lib/log';
import { ES_BASE_URL } from '../es/fuels';
import { parseEsResponse, type EsResponse } from '../es/parse';
import { emptySeries, type History } from './store';

/** Jours téléchargés par nuit (12 Mo chacun) : un an est rattrapé en deux semaines environ (D10). */
export const ES_DAYS_PER_NIGHT = 30;
/** Téléchargements simultanés. */
const PARALLEL = 3;
const MIN_STATIONS = 8000;

/** Prix d'un jour : id -> millièmes d'euro par carburant (0 = absent). */
export type DayPrices = Map<number, number[]>;

/** "20-12-2026", format attendu par EstacionesTerrestresHist. */
export const esDate = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10).split('-').reverse().join('-');

async function fetchDay(day: number): Promise<DayPrices> {
  const label = `ES historique ${esDate(day)}`;
  const json = await fetchJson<EsResponse>(`${ES_BASE_URL}EstacionesTerrestresHist/${esDate(day)}`, { label, timeoutMs: 120_000, attempts: 2, backoffMs: 5000 });
  const { stations } = parseEsResponse(json);
  if (stations.length < MIN_STATIONS) throw new Error(`${label} : seulement ${stations.length} stations`);
  return new Map(stations.map((s) => [s.id, TILE_FUELS.map((f) => Math.round((s.prices[f]?.price ?? 0) * 1000))]));
}

/** Ajoute le jour qui suit (`to + 1`) ou précède (`from - 1`) la période déjà couverte. */
export function addDay(h: History, day: number, prices: DayPrices): void {
  const forward = day === h.to + 1;
  if (!forward && day !== h.from - 1) throw new Error(`jour ${day} non contigu à [${h.from}, ${h.to}]`);
  for (const [id, list] of prices) {
    let s = h.series.get(id);
    if (!s) h.series.set(id, (s = emptySeries()));
    list.forEach((p, fi) => {
      if (!p) return;
      const pts = s[fi]!;
      if (forward) {
        if (pts[pts.length - 1]?.[1] !== p) pts.push([day, p]);
      } else if (pts[0]?.[1] === p) pts[0][0] = day;
      else pts.unshift([day, p]);
    });
  }
  if (forward) h.to = day;
  else h.from = day;
}

/**
 * Historique Espagne : le ministère n'offre qu'un fichier par jour. On complète d'abord jusqu'à
 * hier, puis on remonte dans le passé. Au premier échec la nuit s'arrête là : la période couverte
 * reste d'un seul tenant et la suite est reprise la nuit d'après.
 */
export async function buildEsHistory(prev: History | null, today: number, get: (day: number) => Promise<DayPrices> = fetchDay, max = ES_DAYS_PER_NIGHT): Promise<History | null> {
  const oldest = today - HISTORY_DAYS;
  const yesterday = today - 1;
  // Historique interrompu depuis plus d'un an : plus rien d'utilisable.
  const h: History = prev && prev.to >= oldest ? prev : { from: today, to: yesterday, series: new Map() };
  const fresh = h.from === today;
  // Jours manquants, contigus à la période couverte : vers hier d'abord, puis vers le passé.
  const todo: number[] = [];
  for (let d = h.to + 1; d <= yesterday; d++) todo.push(d);
  for (let d = h.from - 1; d >= oldest; d--) todo.push(d);
  const days = todo.slice(0, max);
  let added = 0;
  try {
    for (let k = 0; k < days.length; k += PARALLEL) {
      const batch = days.slice(k, k + PARALLEL);
      const got = await Promise.allSettled(batch.map(get));
      // Ajout dans l'ordre : un échec au milieu du lot écarte aussi les jours qui le suivent.
      for (const [n, r] of got.entries()) {
        if (r.status === 'rejected') throw r.reason;
        addDay(h, batch[n]!, r.value);
        added++;
      }
    }
  } catch (e) {
    log.warn(`ES historique interrompu après ${added} jour(s) : ${errMsg(e)}`);
  }
  if (!added && (fresh || h.from >= oldest)) return null;
  h.from = Math.max(h.from, oldest);
  log.info(`ES historique : ${added} jour(s) ajouté(s), ${h.to - h.from + 1} jour(s) couverts`);
  return h;
}
