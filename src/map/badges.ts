import { BRAND_BY_ID, OTHER_BRAND } from '../../shared/brands';

/**
 * Enseigne affichée sur les marqueurs (D44, D45). Le logo `src/assets/logos/<id>.png` (id de
 * shared/brands.ts) est utilisé quand il existe ; sinon, et le temps qu'il se charge, une
 * pastille aux couleurs de l'enseigne avec un sigle court, dessinée dans un canvas.
 */
export interface Badge {
  text: string;
  bg: string;
  fg?: string;
  /** Liseré intérieur (logos sur fond blanc). */
  ring?: string;
}

export const BADGES: Record<string, Badge> = {
  total: { text: 'TE', bg: '#e4032e' },
  'total-access': { text: 'TA', bg: '#e4032e', fg: '#ffd400' },
  elan: { text: 'élan', bg: '#0b6fb8' },
  as24: { text: 'AS24', bg: '#d7001d' },
  intermarche: { text: 'ITM', bg: '#e2001a' },
  netto: { text: 'N', bg: '#ffdd00', fg: '#d10019' },
  carrefour: { text: 'C', bg: '#1e5bc6' },
  leclerc: { text: 'E.L', bg: '#0066b3', fg: '#ffffff', ring: '#f39200' },
  'systeme-u': { text: 'U', bg: '#ffffff', fg: '#e2001a', ring: '#004c97' },
  auchan: { text: 'A', bg: '#d6001c' },
  alcampo: { text: 'A', bg: '#d6001c' },
  esso: { text: 'Esso', bg: '#ffffff', fg: '#e2001a', ring: '#0047ba' },
  bp: { text: 'bp', bg: '#009b3a', fg: '#ffe600' },
  shell: { text: 'S', bg: '#ffd500', fg: '#dd1d21' },
  avia: { text: 'AVIA', bg: '#e2001a' },
  eni: { text: 'eni', bg: '#ffd200', fg: '#111111' },
  dyneff: { text: 'D', bg: '#003f8a' },
  casino: { text: 'C', bg: '#00843d', ring: '#e2001a' },
  cora: { text: 'cora', bg: '#e2001a' },
  vito: { text: 'V', bg: '#00863f' },
  repsol: { text: 'R', bg: '#ff6a00' },
  campsa: { text: 'C', bg: '#c8102e', fg: '#ffd400' },
  petronor: { text: 'P', bg: '#00843d' },
  moeve: { text: 'M', bg: '#2d2a6e' },
  galp: { text: 'galp', bg: '#ff6600' },
  ballenoil: { text: 'B', bg: '#00a0e3' },
  plenoil: { text: 'P', bg: '#00a99d' },
  petroprix: { text: 'PP', bg: '#e30613' },
  q8: { text: 'Q8', bg: '#003e7e', fg: '#ffcc00' },
  bonarea: { text: 'bon', bg: '#e30613' },
  eroski: { text: 'E', bg: '#e2001a' },
  disa: { text: 'DISA', bg: '#004b93' },
  tamoil: { text: 'T', bg: '#e2001a' },
};

const NEUTRAL = '#5f6b7a';

/** Pastille d'une marque, avec un sigle tiré du nom pour celles sans couleur définie. */
export function badgeFor(brand: string): Badge {
  const b = BADGES[brand];
  if (b) return b;
  if (brand === OTHER_BRAND || !BRAND_BY_ID.has(brand)) return { text: '', bg: NEUTRAL };
  const label = BRAND_BY_ID.get(brand)!.label.replace(/\(.*\)/, '').trim();
  const words = label.split(/[\s/-]+/).filter(Boolean);
  const text = words.length > 1 ? words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') : label.slice(0, 3);
  return { text, bg: NEUTRAL };
}

/** Logos d'enseigne (PNG produits par tools/logos.mjs, sources dans src/assets/logos/SOURCES.md). */
const LOGOS: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../assets/logos/*.png', { eager: true, query: '?url', import: 'default' })).map(([path, url]) => [
    path.replace(/^.*\/|\.png$/g, ''),
    url,
  ]),
);

export const logoUrl = (brand: string): string | undefined => LOGOS[brand];

/** Taille du canvas (pixels physiques) ; affichée en BADGE_SIZE / PIXEL_RATIO px CSS (40 px). */
export const BADGE_SIZE = 80;
/** Le dessin se fait dans un repère de U × U unités, mis à l'échelle du canvas. */
const U = 64;
export const PIXEL_RATIO = 2;

function disk(ctx: CanvasRenderingContext2D, r: number, color: string) {
  ctx.beginPath();
  ctx.arc(U / 2, U / 2, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

/** Pompe stylisée pour « Autres / Indépendants ». */
function pump(ctx: CanvasRenderingContext2D) {
  const c = U / 2;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(c - 10, c - 13, 14, 26);
  ctx.fillStyle = NEUTRAL;
  ctx.fillRect(c - 7, c - 10, 8, 7);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(c + 4, c - 6);
  ctx.lineTo(c + 10, c - 2);
  ctx.lineTo(c + 10, c + 8);
  ctx.stroke();
}

/** Dessine la pastille (fond blanc + disque coloré + sigle) ; `logo` la remplace par l'image. */
export function drawBadge(brand: string, logo?: CanvasImageSource & { width: number; height: number }): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = BADGE_SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(BADGE_SIZE / U, BADGE_SIZE / U);
  const c = U / 2;
  disk(ctx, c, '#ffffff');
  if (logo) {
    // Logo contenu dans le disque blanc : 62 % du diamètre en hauteur, jusqu'à 80 % en largeur
    // pour les logos larges (leurs coins restent dans le disque).
    const k = Math.min((U * 0.8) / logo.width, (U * 0.62) / logo.height);
    const w = logo.width * k;
    const h = logo.height * k;
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, c - 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(logo, c - w / 2, c - h / 2, w, h);
    ctx.restore();
  } else {
    const b = badgeFor(brand);
    disk(ctx, c - 3, b.ring ?? b.bg);
    if (b.ring) disk(ctx, c - 7, b.bg);
    if (brand === OTHER_BRAND || !b.text) pump(ctx);
    else {
      const max = (c - (b.ring ? 8 : 4)) * 1.6;
      let size = b.text.length <= 1 ? 30 : b.text.length === 2 ? 24 : 19;
      ctx.font = `800 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
      while (ctx.measureText(b.text).width > max && size > 10) {
        size -= 1;
        ctx.font = `800 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
      }
      ctx.fillStyle = b.fg ?? '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.text, c, c + 1);
    }
  }
  return ctx.getImageData(0, 0, BADGE_SIZE, BADGE_SIZE);
}

export const BADGE_PREFIX = 'brand-';

/** Étiquette de prix : image SDF étirable, teintée par MapLibre selon le prix (D46). */
export const PRICE_PILL = 'price-pill';

/**
 * Pilule arrondie en champ de distance signée (SDF) : MapLibre peut la teindre (`icon-color`)
 * et l'étirer autour du texte (`icon-text-fit`). Encodage des glyphes MapLibre : bord à 0,75,
 * 8 px de distance couverts de part et d'autre.
 */
export function pricePill(): {
  image: { width: number; height: number; data: Uint8Array };
  options: { pixelRatio: number; sdf: true; stretchX: [number, number][]; stretchY: [number, number][]; content: [number, number, number, number] };
} {
  const W = 48;
  const H = 36;
  const B = 4; // marge pour le dégradé de distance hors de la forme
  const r = (H - 2 * B) / 2;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      // Distance signée à un rectangle aux bouts arrondis (négative à l'intérieur).
      const px = x + 0.5;
      const py = y + 0.5;
      const cx = Math.min(Math.max(px, B + r), W - B - r);
      const d = Math.hypot(px - cx, py - H / 2) - r;
      // 0,75 sur le bord, 0 à 8 px à l'extérieur (même pente que les glyphes).
      const a = Math.round(Math.min(Math.max(255 * 0.75 * (1 - d / 8), 0), 255));
      data[(y * W + x) * 4 + 3] = a;
    }
  }
  return {
    image: { width: W, height: H, data },
    options: {
      pixelRatio: PIXEL_RATIO,
      sdf: true,
      stretchX: [[B + r, W - B - r]],
      stretchY: [[H / 2 - 1, H / 2 + 1]],
      content: [B + 6, B + 3, W - B - 6, H - B - 3],
    },
  };
}

/** Badge « ★ Moins cher » posé au-dessus de la station la moins chère de la vue. */
export const BEST_TAG = 'best-tag';

export function drawBestTag(): ImageData {
  const label = '★ Moins cher';
  const font = `800 22px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = font;
  const H = 40;
  const W = Math.ceil(probe.measureText(label).width) + 28;
  const tip = 8; // pointe vers la station
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H + tip;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#12813f';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(1.5, 1.5, W - 3, H - 3, (H - 3) / 2);
  ctx.moveTo(W / 2 - tip, H - 2);
  ctx.lineTo(W / 2, H + tip - 2);
  ctx.lineTo(W / 2 + tip, H - 2);
  ctx.fill();
  ctx.stroke();
  // Recouvre le trait blanc entre la pilule et la pointe.
  ctx.fillRect(W / 2 - tip + 2, H - 5, 2 * tip - 4, 4);
  ctx.font = font;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, W / 2, H / 2 + 1);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}
