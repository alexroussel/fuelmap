// Contours des départements et provinces pour les statistiques (D54) : `node tools/outlines.mjs <fichier>`.
// Source : Natural Earth, domaine public, ne_10m_admin_1_states_provinces.geojson
// (https://github.com/nvkelso/natural-earth-vector, 40 Mo). Le résultat, src/assets/outlines.json,
// est versionné : à relancer seulement si les découpages changent. Demande des données locales
// (`npm run data`) : la zone de chaque contour est celle de la majorité des stations qu'il contient.
import { readFile, writeFile } from 'node:fs/promises';

const src = process.argv[2];
if (!src) throw new Error('usage : node tools/outlines.mjs ne_10m_admin_1_states_provinces.geojson');
const { features } = JSON.parse(await readFile(src, 'utf8'));

const inside = (ring, x, y) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

const out = {};
for (const [country, adm] of [['FR', 'FRA'], ['ES', 'ESP']]) {
  const st = JSON.parse(await readFile(`public/data/${country.toLowerCase()}/stations.json`, 'utf8'));
  const zones = {};
  for (const f of features.filter((x) => x.properties.adm0_a3 === adm)) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const votes = new Map();
    st.id.forEach((_, i) => {
      const x = st.lon[i] / 1e5;
      const y = st.lat[i] / 1e5;
      if (polys.some((p) => inside(p[0], x, y))) votes.set(st.zones[st.zone[i]], (votes.get(st.zones[st.zone[i]]) ?? 0) + 1);
    });
    const [best] = [...votes].sort((a, b) => b[1] - a[1]);
    if (!best) {
      console.warn(`${country} ${f.properties.name} : aucune station, ignoré`);
      continue;
    }
    if (zones[best[0]]) throw new Error(`${country} ${best[0]} attribué deux fois (${f.properties.name})`);
    const total = [...votes.values()].reduce((a, b) => a + b, 0);
    if (best[1] / total < 0.7) console.warn(`${country} ${f.properties.name} -> ${best[0]} : seulement ${best[1]}/${total}`);
    // Centièmes de degré (≈ 1 km), points répétés retirés. Deux voisins ont les mêmes points : pas de jour entre eux.
    const rings = [];
    for (const [ring] of polys) {
      const flat = [];
      for (const [lon, lat] of ring) {
        const x = Math.round(lon * 100);
        const y = Math.round(lat * 100);
        if (flat[flat.length - 2] !== x || flat[flat.length - 1] !== y) flat.push(x, y);
      }
      // Écarts avec le point précédent : fichier deux fois plus léger.
      if (flat.length >= 8) rings.push(flat.map((v, k) => (k < 2 ? v : v - flat[k - 2])));
    }
    zones[best[0]] = rings;
  }
  const missing = st.zones.filter((z) => !zones[z]);
  console.log(`${country} : ${Object.keys(zones).length} contours${missing.length ? `, sans contour : ${missing.join(', ')}` : ''}`);
  out[country] = zones;
}
const body = JSON.stringify(out);
await writeFile('src/assets/outlines.json', body);
console.log(`src/assets/outlines.json : ${(body.length / 1000).toFixed(0)} Ko`);
