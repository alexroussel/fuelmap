// Historique espagnol construit sur un PC (D51) : le ministère n'accepte pas les connexions de GitHub
// Actions. Le PC l'envoie en pièce jointe d'une release ; history.yml le télécharge puis le publie.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { HistoryFile } from '../../shared/schema';
import { errMsg } from '../lib/http';
import { log } from '../lib/log';
import { HISTORY_DIR, decodeHistory, type History } from './store';

export const RELEASE_TAG = 'historique-es';
export const bundlePath = (root = HISTORY_DIR) => join(root, 'es-history.json.gz');

export async function writeBundle(files: HistoryFile[], root = HISTORY_DIR): Promise<string> {
  const file = bundlePath(root);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, gzipSync(JSON.stringify(files)));
  return file;
}

export async function readBundle(root = HISTORY_DIR): Promise<History | null> {
  let raw: Buffer;
  try {
    raw = await readFile(bundlePath(root));
  } catch {
    return null; // rien d'envoyé
  }
  try {
    return decodeHistory(JSON.parse(gunzipSync(raw).toString('utf8')) as HistoryFile[]);
  } catch (e) {
    log.warn(`ES : historique envoyé illisible (${errMsg(e)})`);
    return null;
  }
}

/** Le plus à jour des deux ; à égalité, le plus long. */
export function bestOf(a: History | null, b: History | null): History | null {
  if (!a || !b) return a ?? b;
  return b.to > a.to || (b.to === a.to && b.from < a.from) ? b : a;
}

/** Envoie le fichier avec `gh` (connecté au compte du dépôt), puis lance la publication. */
export function uploadBundle(file: string): void {
  const gh = (...args: string[]) => execFileSync('gh', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    gh('release', 'view', RELEASE_TAG);
  } catch {
    gh('release', 'create', RELEASE_TAG, '--title', 'Historique des prix Espagne', '--notes', 'Données envoyées par `npm run history:es`, publiées par history.yml.', '--latest=false');
  }
  gh('release', 'upload', RELEASE_TAG, file, '--clobber');
  gh('workflow', 'run', 'history.yml');
  log.info('ES : historique envoyé, publication lancée sur GitHub');
}
