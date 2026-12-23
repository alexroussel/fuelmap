// Historique en mémoire <-> fichiers publiés. Le dossier .history a la même arborescence que le
// site : il sert à la fois d'état entre deux nuits (cache Actions) et de contenu à publier.
import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { TILE_FUELS } from '../../shared/fuels';
import { clipSeries, decodeSeries, encodeSeries, type Point } from '../../shared/history';
import { SCHEMA_VERSION, isSafeZone, paths, type CountryCode, type HistoryFile, type StationsFile } from '../../shared/schema';
import { errMsg, fetchRetry } from '../lib/http';
import { log } from '../lib/log';
import { buildTrend } from './trend';

export const HISTORY_DIR = process.env.CARBU_HISTORY_DIR ?? '.history';

export interface History {
  /** Jours couverts (inclus), en jours depuis l'epoch. */
  from: number;
  to: number;
  /** id de station -> une série par carburant (ordre TILE_FUELS). */
  series: Map<number, Point[][]>;
}

export const emptySeries = (): Point[][] => TILE_FUELS.map(() => []);

const dirOf = (root: string, c: CountryCode) => join(root, 'data', c.toLowerCase(), 'h');

/** Zone de chaque station publiée : l'historique suit le même découpage que les fichiers de détail. */
export const zoneMap = (f: StationsFile): Map<number, string> => new Map(f.id.map((id, i) => [id, f.zones[f.zone[i]!]!]));

export function encodeHistory(country: CountryCode, h: History, zones: Map<number, string>): HistoryFile[] {
  const files = new Map<string, HistoryFile>();
  for (const [id, series] of [...h.series].sort((a, b) => a[0] - b[0])) {
    const zone = zones.get(id);
    if (!zone) continue; // station disparue du flux courant
    const item: Record<string, number[]> = {};
    series.forEach((pts, fi) => {
      const kept = clipSeries(pts, h.from, h.to);
      if (kept.length) item[fi] = encodeSeries(kept, h.from);
    });
    if (!Object.keys(item).length) continue;
    let f = files.get(zone);
    if (!f) files.set(zone, (f = { schema: SCHEMA_VERSION, country, zone, from: h.from, to: h.to, fuels: [...TILE_FUELS], items: {} }));
    f.items[String(id)] = item;
  }
  return [...files.values()];
}

export function decodeHistory(files: HistoryFile[]): History | null {
  const first = files[0];
  if (!first) return null;
  const h: History = { from: first.from, to: first.to, series: new Map() };
  for (const f of files) {
    // Fichiers de nuits différentes ou d'un autre format : état inutilisable, on repart de zéro.
    if (f.schema !== SCHEMA_VERSION || f.from !== h.from || f.to !== h.to || f.fuels.join() !== TILE_FUELS.join()) return null;
    for (const [id, item] of Object.entries(f.items)) {
      const s = emptySeries();
      for (const [fi, flat] of Object.entries(item)) s[Number(fi)] = decodeSeries(flat, f.from);
      h.series.set(Number(id), s);
    }
  }
  return h;
}

/** Remplace l'historique d'un pays en une fois : un arrêt en cours d'écriture laisse l'ancien intact. */
export async function saveHistory(files: HistoryFile[], country: CountryCode, root = HISTORY_DIR): Promise<number> {
  const dir = dirOf(root, country);
  const tmp = `${dir}.tmp`;
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });
  let bytes = 0;
  for (const f of files) {
    if (!isSafeZone(f.zone)) continue;
    const body = JSON.stringify(f);
    bytes += body.length;
    await writeFile(join(tmp, `${f.zone}.json`), body);
  }
  await rm(dir, { recursive: true, force: true });
  await rename(tmp, dir);
  return bytes;
}

export async function loadHistory(country: CountryCode, root = HISTORY_DIR): Promise<History | null> {
  try {
    const dir = dirOf(root, country);
    const names = (await readdir(dir)).filter((n) => n.endsWith('.json'));
    return decodeHistory(await Promise.all(names.map(async (n) => JSON.parse(await readFile(join(dir, n), 'utf8')) as HistoryFile)));
  } catch {
    return null;
  }
}

/**
 * Cache Actions perdu : reprend l'historique du site en ligne, pour ne pas l'effacer au
 * déploiement suivant (et pour l'Espagne, ne pas refaire tout le rattrapage).
 */
export async function restoreFromSite(country: CountryCode, zones: string[], siteUrl: string | null, root = HISTORY_DIR): Promise<boolean> {
  if (!siteUrl) return false;
  const base = siteUrl.replace(/\/?$/, '/');
  const files: HistoryFile[] = [];
  const get = async (z: string) => {
    const res = await fetch(new URL(paths.history(country, z), base), { method: 'HEAD', signal: AbortSignal.timeout(20_000) });
    if (res.status === 404) return; // zone sans historique
    const full = await fetchRetry(new URL(paths.history(country, z), base).href, { label: `historique en ligne ${country}/${z}`, timeoutMs: 30_000 });
    files.push((await full.json()) as HistoryFile);
  };
  try {
    const todo = zones.filter(isSafeZone);
    for (let k = 0; k < todo.length; k += 8) await Promise.all(todo.slice(k, k + 8).map(get));
  } catch (e) {
    log.warn(`${country} : historique en ligne illisible (${errMsg(e)})`);
    return false;
  }
  if (!decodeHistory(files)) return false;
  await saveHistory(files, country, root);
  log.info(`${country} : historique repris du site en ligne (${files.length} fichiers)`);
  return true;
}

/** Copie l'historique d'un pays dans le dossier publié. Sans historique : rien, l'app le signale. */
export async function publishHistory(country: CountryCode, outDir: string, zones: string[], siteUrl: string | null, root = HISTORY_DIR): Promise<void> {
  const src = dirOf(root, country);
  const has = async () => (await readdir(src).catch(() => [])).length > 0;
  if (!(await has()) && !(await restoreFromSite(country, zones, siteUrl, root))) {
    log.info(`${country} : pas encore d'historique (npm run history)`);
    return;
  }
  const dest = dirOf(outDir, country);
  await mkdir(dirname(dest), { recursive: true });
  await rm(dest, { recursive: true, force: true });
  await cp(src, dest, { recursive: true });

  // Tendance nationale (D54). Accessoire : son échec ne doit pas empêcher la publication.
  try {
    const names = (await readdir(dest)).filter((n) => n.endsWith('.json'));
    const files = await Promise.all(names.map(async (n) => JSON.parse(await readFile(join(dest, n), 'utf8')) as HistoryFile));
    const current = JSON.parse(await readFile(join(outDir, paths.stations(country)), 'utf8')) as StationsFile;
    const trend = buildTrend(files, current);
    if (trend) await writeFile(join(outDir, paths.trend(country)), JSON.stringify(trend));
  } catch (e) {
    log.warn(`${country} : tendance nationale non calculée (${errMsg(e)})`);
  }
}
