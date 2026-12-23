import { fold } from '../shared/text';
import type { ZonesFile } from '../shared/schema';
import { advancedPredicate } from './advanced';
import type { StationTable } from './data';
import type { Selection } from './state';

/** Distance en km (haversine). */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r;
  const dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

/** Prédicat "la station i est dans la zone choisie" (sans tenir compte des marques ni du carburant). */
export function zonePredicate(t: StationTable, z: ZonesFile, sel: Selection): (i: number) => boolean {
  switch (sel.mode) {
    case 'country':
      return () => true;
    case 'region': {
      if (!sel.zone) return () => true;
      const deps = new Set(z.deps.filter((d) => d[2] === sel.zone).map((d) => t.zones.indexOf(d[0])));
      return (i) => deps.has(t.zone[i]!);
    }
    case 'dep': {
      if (!sel.zone) return () => true;
      const zi = t.zones.indexOf(sel.zone);
      return (i) => t.zone[i] === zi;
    }
    case 'city': {
      if (!sel.zone) return () => true;
      const ci = z.communes.findIndex((c) => c[0] === sel.zone);
      return (i) => t.commune[i] === ci;
    }
    case 'near': {
      const near = sel.near;
      if (!near) return () => false;
      return (i) => distanceKm(near.lat, near.lon, t.lat[i]!, t.lon[i]!) <= sel.radiusKm;
    }
  }
}

export function brandPredicate(t: StationTable, sel: Selection): (i: number) => boolean {
  if (sel.brands === 'all') return () => true;
  const wanted = new Set(sel.brands.map((b) => t.brands.indexOf(b)).filter((x) => x >= 0));
  return (i) => wanted.has(t.brand[i]!);
}

export interface Filtered {
  /** Index des stations retenues : zone + marques + carburant vendu (prix connu ou rupture temporaire). */
  indices: Int32Array;
  /** Nombre de stations de la zone (filtres avancés compris) par marque (pour les compteurs du filtre), tous carburants confondus. */
  brandCounts: Map<string, number>;
  /** Stations masquées par « Ouvert maintenant » faute d'horaires (mêmes zone, marques et carburant). */
  unknownHours: number;
}

/**
 * Stations à afficher. Une station qui ne vend pas le carburant (ni prix, ni rupture temporaire)
 * est masquée ; une rupture définitive signifie "ne vend pas".
 */
export function filterStations(t: StationTable, z: ZonesFile, sel: Selection, now = Date.now()): Filtered {
  const inZone = zonePredicate(t, z, sel);
  const brandOk = brandPredicate(t, sel);
  const adv = advancedPredicate(t, sel.filters, now);
  let unknownHours = 0;
  const fi = t.fuels.indexOf(sel.fuel);
  const bit = 1 << fi;
  const out: number[] = [];
  const brandCounts = new Map<string, number>();
  for (let i = 0; i < t.n; i++) {
    if (!inZone(i)) continue;
    const sells = !Number.isNaN(t.price[fi]![i]!) || (t.ruptTemp[i]! & bit) !== 0;
    if (!adv.keep(i)) {
      if (sells && brandOk(i) && adv.unknown(i)) unknownHours++;
      continue;
    }
    const b = t.brands[t.brand[i]!]!;
    brandCounts.set(b, (brandCounts.get(b) ?? 0) + 1);
    if (sells && brandOk(i)) out.push(i);
  }
  return { indices: Int32Array.from(out), brandCounts, unknownHours };
}

/** Percentile (0–1) d'un tableau trié. */
export function percentile(sorted: ArrayLike<number>, q: number): number {
  if (!sorted.length) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

export interface PriceStats {
  count: number;
  min: number;
  avg: number;
  max: number;
  /** Bornes de l'échelle de couleur (percentiles 5 et 95, cf. DECISIONS.md D15). */
  lo: number;
  hi: number;
}

/** Statistiques de prix des stations `indices` pour la colonne carburant `fi` (stations en rupture exclues). */
export function priceStats(t: StationTable, fi: number, indices: ArrayLike<number>): PriceStats | null {
  const col = t.price[fi]!;
  const bit = 1 << fi;
  const prices: number[] = [];
  for (let k = 0; k < indices.length; k++) {
    const i = indices[k]!;
    const p = col[i]!;
    if (!Number.isNaN(p) && !(t.ruptTemp[i]! & bit)) prices.push(p);
  }
  if (!prices.length) return null;
  prices.sort((a, b) => a - b);
  let lo = percentile(prices, 0.05);
  let hi = percentile(prices, 0.95);
  if (hi - lo < 0.005) {
    // Prix quasi identiques : échelle minimale pour éviter de tout colorer en rouge ou en vert.
    lo -= 0.01;
    hi += 0.01;
  }
  return {
    count: prices.length,
    min: prices[0]!,
    avg: prices.reduce((s, p) => s + p, 0) / prices.length,
    max: prices[prices.length - 1]!,
    lo,
    hi,
  };
}

/** Part basse de l'échelle de couleur considérée comme « verte » (anneaux des moins chères). */
export const GREEN_SHARE = 0.25;

/**
 * Stations à mettre en avant (D46) : les `n` moins chères parmi `indices` (ruptures et prix
 * absents exclus), plus toutes celles au même prix que la dernière retenue. `star` marque
 * celles au prix minimum, limitées à `maxStars` pour ne pas couvrir la carte d'étiquettes.
 * Au-dessus de `maxPrice` (hors de la partie verte de l'échelle), seules celles au prix minimum
 * sont gardées : un anneau vert sur un prix orange ou rouge prêterait à confusion.
 */
export function cheapest(
  t: StationTable,
  fi: number,
  indices: ArrayLike<number>,
  n = 3,
  maxStars = 5,
  maxPrice = Infinity,
): { i: number; star: boolean }[] {
  const col = t.price[fi]!;
  const bit = 1 << fi;
  const valid: number[] = [];
  for (let k = 0; k < indices.length; k++) {
    const i = indices[k]!;
    if (!Number.isNaN(col[i]!) && !(t.ruptTemp[i]! & bit)) valid.push(i);
  }
  if (!valid.length) return [];
  valid.sort((a, b) => col[a]! - col[b]! || a - b);
  const min = col[valid[0]!]!;
  const out: { i: number; star: boolean }[] = [];
  let stars = 0;
  for (const i of valid) {
    const p = col[i]!;
    const atMin = p - min < 0.0005;
    // Au-delà de `n`, seuls les ex æquo de la dernière station retenue sont ajoutés.
    if (out.length >= n && p - col[out[out.length - 1]!.i]! >= 0.0005) break;
    if (!atMin && p > maxPrice) break;
    const star = atMin && stars < maxStars;
    if (star) stars++;
    out.push({ i, star });
  }
  return out;
}

/** Emprise [ouest, sud, est, nord] des stations, null si vide. */
export function bounds(t: StationTable, indices: ArrayLike<number>): [number, number, number, number] | null {
  if (!indices.length) return null;
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (let k = 0; k < indices.length; k++) {
    const i = indices[k]!;
    w = Math.min(w, t.lon[i]!);
    e = Math.max(e, t.lon[i]!);
    s = Math.min(s, t.lat[i]!);
    n = Math.max(n, t.lat[i]!);
  }
  return [w, s, e, n];
}

// ---------------------------------------------------------------------------------------------
// Autocomplétion des zones

export interface ZoneSuggestion {
  code: string;
  label: string;
  /** Précision affichée à droite (département de la ville, code du département…). */
  hint: string;
  stations: number;
}

/** Index de recherche d'un mode de zone, construit une fois par pays et par mode. */
export function zoneCandidates(t: StationTable, z: ZonesFile, mode: 'region' | 'dep' | 'city'): (ZoneSuggestion & { key: string })[] {
  const byDep = new Map<number, number>();
  const byCommune = new Map<number, number>();
  for (let i = 0; i < t.n; i++) {
    byDep.set(t.zone[i]!, (byDep.get(t.zone[i]!) ?? 0) + 1);
    byCommune.set(t.commune[i]!, (byCommune.get(t.commune[i]!) ?? 0) + 1);
  }
  const depCount = (code: string) => byDep.get(t.zones.indexOf(code)) ?? 0;
  if (mode === 'region') {
    return z.regions.map(([code, name]) => ({
      code,
      label: name,
      hint: '',
      stations: z.deps.filter((d) => d[2] === code).reduce((s, d) => s + depCount(d[0]), 0),
      key: fold(name),
    }));
  }
  if (mode === 'dep') {
    return z.deps.map(([code, name]) => ({ code, label: name, hint: code, stations: depCount(code), key: `${fold(name)} ${code}` }));
  }
  return z.communes.map(([code, name, dep], ci) => ({ code, label: name, hint: dep, stations: byCommune.get(ci) ?? 0, key: fold(name) }));
}

/**
 * Suggestions classées : correspondance en début de nom, puis en début de mot, puis n'importe où ;
 * à égalité, les zones ayant le plus de stations d'abord. Un code ("38", "2A") correspond au département.
 */
export function searchZones<T extends ZoneSuggestion & { key: string }>(cands: T[], query: string, limit = 8): T[] {
  const q = fold(query).replace(/\bSTE\b/g, 'SAINTE').replace(/\bST\b/g, 'SAINT');
  if (!q) return [];
  const scored: [number, T][] = [];
  for (const c of cands) {
    let score: number;
    if (c.hint === q || c.code === q) score = 0;
    else if (c.key.startsWith(q)) score = 1;
    else if (c.key.includes(` ${q}`)) score = 2;
    else if (c.key.includes(q)) score = 3;
    else continue;
    scored.push([score, c]);
  }
  scored.sort((a, b) => a[0] - b[0] || b[1].stations - a[1].stations || a[1].label.localeCompare(b[1].label, 'fr'));
  return scored.slice(0, limit).map((s) => s[1]);
}
