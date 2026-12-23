import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SCHEMA_VERSION, paths, type CountryCode, type Meta, type StationsFile } from '../shared/schema';
import { buildSpain } from './es';
import { buildFrance } from './fr';
import { publishHistory } from './history/store';
import { errMsg } from './lib/http';
import { log } from './lib/log';
import { Previous } from './lib/previous';
import { writeJson } from './output';

export interface RunOptions {
  outDir: string;
  countries: CountryCode[];
  /** Mode rapide (premier `npm run dev`) : pas d'appel Overpass si absent du cache. */
  fast: boolean;
  /** URL du site publié, pour récupérer la dernière version valide en CI (D8). */
  siteUrl: string | null;
}

/** Exécute le pipeline. Renvoie false si aucun pays n'a pu être publié. */
export async function run(opts: RunOptions): Promise<boolean> {
  const generatedAt = new Date().toISOString();
  const siteUrl = opts.siteUrl ? opts.siteUrl.replace(/\/?$/, '/') : null;
  const previous = new Previous(opts.outDir, siteUrl);
  const prevMeta = await previous.meta();
  const meta: Meta = { schema: SCHEMA_VERSION, generatedAt, countries: {} };

  for (const c of opts.countries) {
    try {
      const m =
        c === 'FR'
          ? await buildFrance({ outDir: opts.outDir, previous, fast: opts.fast, generatedAt })
          : await buildSpain({ outDir: opts.outDir, previous, generatedAt });
      if (m) meta.countries[c] = m;
      // Les fichiers du pays viennent d'être réécrits : on y remet l'historique, construit à part (D48).
      const zones = (JSON.parse(await readFile(join(opts.outDir, paths.stations(c)), 'utf8')) as StationsFile).zones;
      await publishHistory(c, opts.outDir, zones, siteUrl);
    } catch (e) {
      log.error(`${c} : erreur inattendue : ${errMsg(e)}`);
      if (e instanceof Error && e.stack) console.error(e.stack);
    }
  }
  // Un pays non reconstruit ce run garde ses fichiers et sa ligne de meta précédents.
  for (const [c, m] of Object.entries(prevMeta?.countries ?? {}) as [CountryCode, Meta['countries'][CountryCode]][]) {
    if (!meta.countries[c] && m && !opts.countries.includes(c)) meta.countries[c] = m;
  }

  if (!Object.keys(meta.countries).length) {
    log.error('aucun pays publiable : meta.json non écrit');
    return false;
  }
  await writeJson(opts.outDir, paths.meta, meta);
  log.info(`meta.json écrit (${Object.entries(meta.countries).map(([c, m]) => `${c}=${m!.status}`).join(', ')})`);
  return true;
}
