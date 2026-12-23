// Alertes de prix par ntfy.sh (D57).
//   En CI : configuration dans le secret ALERTES ; `--test` envoie un message d'essai.
//   Sur le PC : `npm run alertes` crée puis vérifie alertes.txt ; `-- --envoyer` ; `-- --publier`.
// Les journaux GitHub d'un dépôt public sont lisibles par tous : n'y écrire ni lieu, ni sujet.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { paths, type StationsFile, type ZonesFile } from '../../shared/schema';
import { errMsg, fetchRetry } from '../lib/http';
import { log } from '../lib/log';
import { notices, testNotice, type Notice } from './check';
import { parseConfig, type Config } from './config';

const FILE = 'alertes.txt';
const args = process.argv.slice(2);
const siteUrl = process.env.SITE_URL || null;

const readJson = async <T>(rel: string) => JSON.parse(await readFile(join('public', rel), 'utf8')) as T;

async function send(c: Config, n: Notice): Promise<void> {
  await fetchRetry('https://ntfy.sh/', {
    label: 'envoi ntfy',
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(c.token ? { Authorization: `Bearer ${c.token}` } : {}) },
    body: JSON.stringify({ topic: c.topic, title: n.title, message: n.message, click: n.click, tags: ['fuelpump'] }),
    timeoutMs: 20_000,
    // Limites de ntfy.sh par adresse IP, partagée entre utilisateurs de GitHub Actions.
    attempts: 4,
    backoffMs: 5000,
  });
}

async function ci(text: string): Promise<void> {
  const [after, zones] = await Promise.all([readJson<StationsFile>(paths.stations('FR')), readJson<ZonesFile>(paths.zones('FR'))]);
  const c = parseConfig(text, zones);
  if (c.errors.length) log.warn(`alertes : ${c.errors.length} ligne(s) à corriger (${c.errors.map((e) => e.line).join(', ')}) ; détail avec « npm run alertes »`);
  if (!c.topic) throw new Error('alertes : sujet ntfy absent ou invalide');
  let list: Notice[];
  if (args.includes('--test')) list = [testNotice(c, after, zones)];
  else {
    if (!siteUrl) throw new Error('alertes : SITE_URL absent');
    const res = await fetchRetry(new URL(paths.stations('FR'), siteUrl.replace(/\/?$/, '/')).href, { label: 'prix publiés', attempts: 2, timeoutMs: 30_000 });
    list = notices(c, (await res.json()) as StationsFile, after, zones, siteUrl);
  }
  for (const n of list) await send(c, n);
  log.info(`alertes : ${c.rules.length} surveillée(s), ${list.length} message(s) envoyé(s)`);
}

async function local(): Promise<void> {
  let text: string;
  try {
    text = await readFile(FILE, 'utf8');
  } catch {
    text = `# Alertes de prix. Ce fichier reste sur ce PC (ignoré par Git).
# Sujet ntfy : fait office de mot de passe, ne le partagez pas.
sujet = carburants-${randomBytes(12).toString('hex')}

# Une alerte par ligne : carburant, prix maximal, commune (département), rayon.
# Carburants : gazole, sp95, e10, sp98, e85, gplc. France seulement.
# Retirez le # devant l'exemple et adaptez-le :
# gazole 1,75 Toulouse (31) 10 km
`;
    await writeFile(FILE, text);
    console.log(`${FILE} créé. Ajoutez vos alertes, puis relancez « npm run alertes ».`);
    return;
  }
  const [t, zones] = await Promise.all([readJson<StationsFile>(paths.stations('FR')), readJson<ZonesFile>(paths.zones('FR'))]);
  const c = parseConfig(text, zones);
  const n = testNotice(c, t, zones);
  console.log(`${n.title}\n${n.message}\nPrix locaux du ${new Date(t.generatedAt).toLocaleString('fr-FR')} (« npm run data » pour les rafraîchir).`);
  if (c.errors.length || !c.topic) {
    process.exitCode = 1;
    return;
  }
  console.log(`Sujet à suivre dans l'application ntfy : ${c.topic}`);
  if (args.includes('--envoyer')) {
    await send(c, n);
    console.log('Message d’essai envoyé.');
  }
  if (args.includes('--publier')) {
    if (!c.rules.length) throw new Error('aucune alerte à publier');
    const r = spawnSync('gh', ['secret', 'set', 'ALERTES'], { input: text, stdio: ['pipe', 'inherit', 'inherit'] });
    if (r.status !== 0) throw new Error('échec de « gh secret set » (gh est-il connecté ?)');
    console.log('Alertes actives à la prochaine mise à jour des prix.');
  }
}

try {
  if (process.env.GITHUB_ACTIONS) {
    const text = process.env.ALERTES?.trim();
    if (text) await ci(text);
    else log.info('alertes : aucune (secret ALERTES absent)');
  } else await local();
} catch (e) {
  log.error(errMsg(e));
  process.exitCode = 1;
}
