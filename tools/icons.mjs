// Génère les icônes PNG de la PWA à partir de public/icons/icon.svg : `node tools/icons.mjs`.
// Les PNG produits sont versionnés : ce script n'est à relancer que si l'icône change.
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';

const dir = 'public/icons';
const svg = await readFile(`${dir}/icon.svg`);

const outputs = [
  ['icon-192.png', 192, 0],
  ['icon-512.png', 512, 0],
  ['apple-touch-icon.png', 180, 0],
  // Icône « maskable » : le système peut rogner jusqu'à 20 % de chaque bord, on ajoute une marge.
  ['icon-maskable-512.png', 512, 0.12],
];

for (const [name, size, pad] of outputs) {
  const inner = Math.round(size * (1 - 2 * pad));
  const img = sharp(svg, { density: 384 }).resize(inner, inner);
  const out = pad
    ? sharp({ create: { width: size, height: size, channels: 4, background: '#0b63ce' } }).composite([{ input: await img.png().toBuffer(), gravity: 'center' }])
    : img;
  await out.png({ compressionLevel: 9 }).toFile(`${dir}/${name}`);
  console.log(`${dir}/${name}`);
}
