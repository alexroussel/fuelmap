// Décide, après le pipeline, s'il faut reconstruire et redéployer le site (DECISIONS.md D35).
// Usage CI : `tsx pipeline/ci/should-deploy.ts public/data/meta.json <url du site>` ; écrit
// `deploy=true|false` et `reason=…` dans $GITHUB_OUTPUT.
import { appendFile, readFile } from 'node:fs/promises';
import type { Meta } from '../../shared/schema';

/** Au-delà, on redéploie même sans changement de prix : le bandeau « généré il y a » reste juste. */
export const MAX_SKIP_MS = 3 * 3600e3;

export interface Decision {
  deploy: boolean;
  reason: string;
}

/** Empreinte de ce qui change réellement pour l'utilisateur : état, heure du flux, nombre de stations, par pays. */
function fingerprint(m: Meta): string {
  return JSON.stringify(
    Object.entries(m.countries)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([c, x]) => [c, x!.status, x!.sourceAt, x!.stations, x!.withPrice]),
  );
}

export function deployDecision(event: string, fresh: Meta, live: Meta | null, now = Date.now()): Decision {
  if (event !== 'schedule') return { deploy: true, reason: `déclenchement « ${event} » : toujours déployé` };
  if (!live) return { deploy: true, reason: 'site en ligne injoignable ou pas encore publié' };
  if (live.schema !== fresh.schema) return { deploy: true, reason: 'format des données modifié' };
  if (fingerprint(live) !== fingerprint(fresh)) return { deploy: true, reason: 'nouvelles données' };
  if (now - Date.parse(live.generatedAt) > MAX_SKIP_MS) return { deploy: true, reason: 'données inchangées mais publication de plus de 3 h' };
  return { deploy: false, reason: 'aucun changement depuis la publication en ligne' };
}

async function main() {
  const [metaPath, siteUrl] = process.argv.slice(2);
  if (!metaPath) throw new Error('usage : should-deploy.ts <meta.json> [url du site]');
  const fresh = JSON.parse(await readFile(metaPath, 'utf8')) as Meta;
  let live: Meta | null = null;
  if (siteUrl) {
    try {
      const res = await fetch(new URL('data/meta.json', siteUrl.replace(/\/?$/, '/')), { signal: AbortSignal.timeout(20_000), cache: 'no-store' });
      if (res.ok) live = (await res.json()) as Meta;
    } catch {
      /* site injoignable : on déploie */
    }
  }
  const d = deployDecision(process.env.DEPLOY_EVENT ?? process.env.GITHUB_EVENT_NAME ?? 'manual', fresh, live);
  console.log(`déploiement : ${d.deploy ? 'oui' : 'non'} (${d.reason})`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `deploy=${d.deploy}\nreason=${d.reason}\n`);
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('pipeline/ci/should-deploy.ts')) await main();
