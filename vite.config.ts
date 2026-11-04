import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import preact from '@preact/preset-vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Fichiers de public/ à mettre en cache (icônes, manifeste) — jamais les données, qui changent à chaque run. */
async function publicAssets(dir = 'public'): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true, recursive: true })) {
    if (!e.isFile()) continue;
    const rel = relative('public', join(e.parentPath, e.name)).replace(/\\/g, '/');
    if (!rel.startsWith('data/')) out.push(rel);
  }
  return out.sort();
}

/**
 * Génère dist/sw.js à partir de src/sw.template.js : liste des fichiers à précharger et version
 * (empreinte du gabarit + des noms hachés) injectées. Une nouvelle version vide les anciens caches.
 */
function serviceWorker(): Plugin {
  return {
    name: 'carburants-service-worker',
    apply: 'build',
    async generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const precache = ['./', ...new Set([...files, ...(await publicAssets())])].filter((f) => f !== 'index.html');
      const template = await readFile('src/sw.template.js', 'utf8');
      const version = createHash('sha256').update(template).update(precache.join('\n')).digest('hex').slice(0, 12);
      const source = template
        .replace("const VERSION = '__VERSION__';", `const VERSION = '${version}';`)
        .replace('const PRECACHE = __PRECACHE__;', `const PRECACHE = ${JSON.stringify(precache, null, 2)};`);
      if (source.includes('__VERSION__') || source.includes('__PRECACHE__')) this.error('sw.template.js : marqueurs non remplacés');
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

// `base: './'` : le site fonctionne aussi bien à la racine qu'en sous-dossier GitHub Pages (/<repo>/).
export default defineConfig({
  base: './',
  plugins: [preact(), serviceWorker()],
  build: {
    target: 'es2022',
    sourcemap: true,
    rollupOptions: {
      // MapLibre (≈ 1 Mo) dans son propre fichier : il ne change presque jamais et reste en cache
      // quand seule l'application est mise à jour.
      output: { manualChunks: (id) => (id.includes('node_modules/maplibre-gl') ? 'maplibre' : undefined) },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    // Les affichages d'heure suivent le fuseau de l'appareil : tests identiques en local et en CI (UTC).
    env: { TZ: 'Europe/Paris' },
  },
});
