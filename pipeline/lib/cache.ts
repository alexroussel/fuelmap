import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { errMsg } from './http';
import { log } from './log';

/** Dossier du cache des sources lentes. En CI, il est conservé entre les runs par actions/cache (D9). */
export const CACHE_DIR = process.env.CARBU_CACHE_DIR ?? '.cache';

export const DAY = 24 * 3600 * 1000;

export interface CachedOptions {
  maxAgeMs: number;
  /** false : ne jamais aller sur le réseau ; copie (même périmée) ou erreur (mode --fast). */
  allowRefresh?: boolean;
}

/**
 * Âge d'une copie. L'heure de téléchargement est gardée dans `<nom>.fetched-at` plutôt que lue sur
 * la date du fichier : une restauration par actions/cache peut remettre les dates à l'heure du run,
 * et la copie paraîtrait alors toujours neuve (jamais rafraîchie).
 */
async function ageOf(file: string): Promise<number> {
  try {
    const t = Date.parse((await readFile(`${file}.fetched-at`, 'utf8')).trim());
    if (Number.isFinite(t)) return Date.now() - t;
  } catch {
    /* ancienne copie sans horodatage : date du fichier */
  }
  try {
    return Date.now() - (await stat(file)).mtimeMs;
  } catch {
    return Infinity;
  }
}

/**
 * Renvoie le contenu en cache s'il a moins de `maxAgeMs`, sinon le retélécharge.
 * Si le téléchargement échoue, la copie périmée est utilisée (avec un avertissement).
 * Lève une erreur seulement s'il n'y a ni réseau ni copie.
 */
export async function cached(
  name: string,
  opts: CachedOptions,
  fetcher: () => Promise<Uint8Array | string>,
): Promise<{ data: Buffer; ageMs: number; refreshed: boolean }> {
  const file = join(CACHE_DIR, name);
  const ageMs = await ageOf(file);
  const hasCopy = Number.isFinite(ageMs);
  if (hasCopy && (ageMs < opts.maxAgeMs || opts.allowRefresh === false)) {
    return { data: await readFile(file), ageMs, refreshed: false };
  }
  if (opts.allowRefresh === false) throw new Error(`${name} absent du cache`);
  try {
    const fresh = await fetcher();
    await mkdir(CACHE_DIR, { recursive: true });
    await writeFile(file, fresh);
    await writeFile(`${file}.fetched-at`, new Date().toISOString());
    return { data: Buffer.from(fresh), ageMs: 0, refreshed: true };
  } catch (e) {
    if (!hasCopy) throw e;
    log.warn(`${name} : rafraîchissement impossible (${errMsg(e)}), copie de ${(ageMs / DAY).toFixed(1)} j utilisée`);
    return { data: await readFile(file), ageMs, refreshed: false };
  }
}
