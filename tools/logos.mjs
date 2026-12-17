// Télécharge les logos d'enseigne affichés sur les marqueurs : `node tools/logos.mjs [id…]`.
// Les PNG produits (src/assets/logos/<id>.png, 128 px, fond transparent) sont versionnés : ce
// script n'est à relancer que pour changer ou ajouter un logo. Sources et licences : SOURCES.md
// (généré ici). Les enseignes absentes de la liste gardent leur pastille dessinée (badges.ts).
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';

const OUT = 'src/assets/logos';
const SIZE = 128;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const WIKI_UA = 'fuelmap-logo-tool/1.0 (open-source fuel price map)';

/** Vignette Wikimedia Commons d'un fichier (largeur standard 960 px). */
const commons = (file) => {
  const name = file.replace(/ /g, '_');
  return {
    url: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(name)}?width=960`,
    page: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name)}`,
  };
};
const site = (url) => ({ url, page: new URL(url).origin });

/**
 * id de marque (shared/brands.ts) → source. `crop` = [x0, y0, x1, y1] en fraction de l'image,
 * pour garder le symbole d'un logo trop large pour un petit disque.
 */
const LOGOS = {
  total: { ...site('https://www.totalenergies.fr/typo3conf/ext/de_site_package/Resources/Public/Dist/Favicon/apple-touch-icon.png'), crop: [0.12, 0.14, 0.88, 0.62], licence: 'Icône du site officiel' },
  'total-access': { same: 'total' },
  elan: { ...commons('Logo Elan.svg'), licence: 'Domaine public (Commons)' },
  as24: { ...commons('LOGO AS 24.png'), crop: [0, 0, 0.72, 1], licence: 'Domaine public (Commons)' },
  netto: { ...commons('French Netto logo 2019.svg'), licence: 'Domaine public (Commons)' },
  carrefour: { ...site('https://www.carrefour.fr/android-chrome-192x192.png'), licence: 'Icône du site officiel' },
  leclerc: { ...commons('E.Leclerc logo.svg'), crop: [0.79, 0, 1, 1], licence: 'Domaine public (Commons)' },
  auchan: { ...site('https://www.auchan.fr/favicon.ico'), licence: 'Icône du site officiel' },
  alcampo: { same: 'auchan' },
  // L'icône d'esso.fr est le Pégase de Mobil : on prend le logo Esso.
  esso: { ...commons('Esso textlogo.svg'), licence: 'Domaine public (Commons)' },
  bp: { ...site('https://www.bp.com/icon.svg'), licence: 'Icône du site officiel' },
  shell: { ...site('https://www.shell.fr/etc.clientlibs/amidala/clientlibs/theme-base/resources/favicon/apple-touch-icon.png'), licence: 'Icône du site officiel' },
  avia: { ...commons('AVIA International logo.svg'), licence: 'Domaine public (Commons)' },
  eni: { ...site('https://www.eni.com/content/dam/enicom/images/favicons/apple-touch-icon-180x180.png'), licence: 'Icône du site officiel' },
  dyneff: { ...commons('Logo Dyneff.svg'), licence: 'Domaine public (Commons)' },
  casino: { ...commons('Casino Logo (2026).svg'), crop: [0, 0.42, 1, 1], licence: 'Domaine public (Commons)' },
  cora: { ...commons('Cora logo.svg'), licence: 'Domaine public (Commons)' },
  vito: { ...commons('Logo Vito.svg'), licence: 'Domaine public (Commons)' },
  repsol: { ...commons('Repsol logo.svg'), crop: [0, 0, 0.33, 1], licence: 'Domaine public (Commons)' },
  campsa: { ...commons('Logo de Campsa.jpg'), licence: 'CC BY-SA 4.0 (Commons)' },
  petronor: { ...commons('Petronor logo 2024.png'), crop: [0, 0, 0.19, 1], licence: 'Domaine public (Commons)' },
  moeve: { ...site('https://www.moeveglobal.com/recursos_alt/images/favicon/apple-touch-icon.png'), licence: 'Icône du site officiel' },
  galp: { ...site('https://www.galp.com/es/img/Galp_favicon.png'), licence: 'Icône du site officiel' },
  ballenoil: { ...site('https://www.ballenoil.es/favicon.svg'), licence: 'Icône du site officiel' },
  plenoil: { ...site('https://plenergy.es/wp-content/uploads/2022/11/favicon.svg'), licence: 'Icône du site officiel' },
  petroprix: { ...site('https://petroprix.com/wp-content/uploads/2022/04/c%CC%A7.svg'), licence: 'Icône du site officiel' },
  q8: { ...commons('Q8 logo.svg'), licence: 'Domaine public (Commons)' },
  bonarea: { ...site('https://www.bonarea.com/img/favicon.png'), licence: 'Icône du site officiel' },
  eroski: { ...site('https://www.eroski.es/wp-content/themes/eroski/img/icons/touch.png'), licence: 'Icône du site officiel' },
  disa: { ...site('https://www.disagrupo.es/assets/img/touch-icon-ipad-retina.png'), licence: 'Icône du site officiel' },
  esclatoil: { ...commons('Esclat logo.svg'), licence: 'Domaine public (Commons)' },
  gasexpress: { ...site('https://www.gasexpress.es/assets/img/favicons/apple-touch-icon-180x180.png'), licence: 'Icône du site officiel' },
  beroil: { ...site('https://www.beroil.es/wp-content/uploads/2018/05/cropped-Beroil-180x180.png'), licence: 'Icône du site officiel' },
  meroil: { ...site('https://www.meroil.es/wp-content/uploads/2023/05/imago180.png'), licence: 'Icône du site officiel' },
  tamoil: { ...commons('Tamoil.svg'), licence: 'Domaine public (Commons)' },
  ham: { ...site('https://ham.es/wp-content/uploads/2024/01/cropped-cropped-grupo-ham-logo-180x180.png'), licence: 'Icône du site officiel' },
};

/** Plus grande image PNG d'un fichier .ico (les entrées BMP sont ignorées). */
function fromIco(buf) {
  if (buf.length < 6 || buf.readUInt16LE(0) !== 0 || buf.readUInt16LE(2) !== 1) return buf;
  let best = null;
  for (let k = 0; k < buf.readUInt16LE(4); k++) {
    const e = 6 + 16 * k;
    const w = buf[e] || 256;
    const data = buf.subarray(buf.readUInt32LE(e + 12), buf.readUInt32LE(e + 12) + buf.readUInt32LE(e + 8));
    if (data.subarray(0, 4).toString('hex') === '89504e47' && (!best || w > best.w)) best = { w, data };
  }
  if (!best) throw new Error('fichier .ico sans image PNG');
  return best.data;
}

async function build(id, src) {
  const r = await fetch(src.url, { headers: { 'user-agent': src.url.includes('wikimedia.org') ? WIKI_UA : UA }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const input = fromIco(Buffer.from(await r.arrayBuffer()));
  let img = sharp(input, { density: 300 }).ensureAlpha();
  if (src.crop) {
    const { width, height } = await img.metadata();
    const [x0, y0, x1, y1] = src.crop;
    img = sharp(
      await img
        .extract({ left: Math.round(x0 * width), top: Math.round(y0 * height), width: Math.round((x1 - x0) * width), height: Math.round((y1 - y0) * height) })
        .png()
        .toBuffer(),
    );
  }
  // Retire les marges unies, puis centre dans un carré transparent.
  const trimmed = await img.trim({ threshold: 12 }).png().toBuffer().catch(() => img.png().toBuffer());
  const png = await sharp(trimmed)
    .resize(SIZE, SIZE, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toBuffer();
  await writeFile(`${OUT}/${id}.png`, png);
}

await mkdir(OUT, { recursive: true });
const only = new Set(process.argv.slice(2));
const failed = [];
for (const [id, src] of Object.entries(LOGOS)) {
  if (only.size && !only.has(id)) continue;
  try {
    const s = src.same ? LOGOS[src.same] : src;
    await build(id, s);
    console.log(`✓ ${id}`);
  } catch (e) {
    failed.push(id);
    console.log(`✗ ${id} : ${e.message}`);
  }
  // Wikimedia limite les requêtes rapprochées.
  if ((src.url ?? '').includes('wikimedia.org')) await new Promise((r) => setTimeout(r, 1500));
}

const rows = Object.entries(LOGOS).map(([id, s]) => {
  const src = s.same ? LOGOS[s.same] : s;
  return `| \`${id}\` | [${new URL(src.page).hostname}](${src.page}) | ${src.licence}${s.same ? ` (comme \`${s.same}\`)` : ''}${src.crop ? ', recadré' : ''} |`;
});
await writeFile(
  `${OUT}/SOURCES.md`,
  `# Sources des logos d'enseigne

Généré par \`node tools/logos.mjs\`. Les logos sont des marques de leurs propriétaires respectifs,
affichés uniquement pour identifier l'enseigne de chaque station. Les enseignes absentes de ce
tableau sont représentées par une pastille dessinée (\`src/map/badges.ts\`).

| Marque | Source | Licence / statut |
| --- | --- | --- |
${rows.join('\n')}
`,
);
if (failed.length) {
  console.log(`\n${failed.length} échec(s) : ${failed.join(', ')}`);
  process.exitCode = 1;
}
