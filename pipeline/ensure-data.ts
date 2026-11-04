// Exécuté avant `npm run dev` : génère les données au premier lancement, sinon indique leur âge.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { paths, type Meta } from '../shared/schema';
import { run } from './run';

const OUT = 'public';

let meta: Meta | null = null;
try {
  meta = JSON.parse(await readFile(join(OUT, paths.meta), 'utf8')) as Meta;
} catch {
  /* premier lancement */
}

if (!meta) {
  console.log('Données absentes : génération initiale (≈ 30 s, `npm run data` pour un rafraîchissement complet)…');
  const ok = await run({ outDir: OUT, countries: ['FR', 'ES'], fast: true, siteUrl: null });
  if (!ok) {
    console.error('Impossible de générer les données (réseau ?). Le site démarre quand même, sans données.');
  }
} else {
  const ageMin = Math.round((Date.now() - Date.parse(meta.generatedAt)) / 60000);
  console.log(`Données locales générées il y a ${ageMin} min. \`npm run data\` pour les rafraîchir.`);
}
