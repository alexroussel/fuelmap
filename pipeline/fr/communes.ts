import { fold } from '../../shared/text';
import { cached, DAY } from '../lib/cache';
import { fetchBytes } from '../lib/http';

const GEO_API = 'https://geo.api.gouv.fr';

export interface Commune {
  code: string;
  name: string;
  cps: string[];
  lat: number;
  lon: number;
  dep: string;
  region: string;
  /** Nom normalisé pour la comparaison avec le champ `ville` des stations. */
  key: string;
}

export interface GeoRefs {
  communes: Commune[];
  regions: [string, string][];
  deps: [string, string, string][];
}

/**
 * Normalise un nom de ville pour comparaison :
 * "ST DENIS CEDEX 2" -> "SAINT DENIS", "Paris 15e Arrondissement" -> "PARIS", "L'Isle-d'Abeau" -> "L ISLE D ABEAU".
 */
export function cityKey(s: string): string {
  return fold(s)
    .replace(/\bCEDEX\b.*$/, '')
    .replace(/\bSTE\b/g, 'SAINTE')
    .replace(/\bST\b/g, 'SAINT')
    .replace(/\s+\d+\s*(ER|E|EME)?(\s+ARRONDISSEMENT)?$/, '')
    .trim();
}

/** Département déduit d'un code postal (Corse : 200xx/201xx -> 2A, 202xx -> 2B ; DOM sur 3 chiffres). */
export function depFromCp(cp: string): string | null {
  if (!/^\d{5}$/.test(cp)) return null;
  if (cp.startsWith('20')) return +cp[2]! <= 1 ? '2A' : '2B';
  if (cp.startsWith('97') || cp.startsWith('98')) return cp.slice(0, 3);
  return cp.slice(0, 2);
}

const dist2 = (a: { lat: number; lon: number }, lat: number, lon: number) => {
  const dx = (a.lon - lon) * Math.cos((lat * Math.PI) / 180);
  const dy = a.lat - lat;
  return dx * dx + dy * dy;
};

const km = (a: { lat: number; lon: number }, lat: number, lon: number) => Math.sqrt(dist2(a, lat, lon)) * 111.2;

/** Au-delà, la commune trouvée par CP est jugée incohérente avec les coordonnées (Arles s'étend sur ~35 km). */
const MAX_CP_KM = 50;

function nearest<T extends { lat: number; lon: number }>(list: T[], lat: number, lon: number): T | null {
  let best: T | null = null;
  let bd = Infinity;
  for (const c of list) {
    const d = dist2(c, lat, lon);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

export class CommuneIndex {
  private readonly byCp = new Map<string, Commune[]>();
  private readonly byDep = new Map<string, Commune[]>();

  constructor(private readonly all: Commune[]) {
    for (const c of all) {
      for (const cp of c.cps) {
        const l = this.byCp.get(cp);
        if (l) l.push(c);
        else this.byCp.set(cp, [c]);
      }
      const l = this.byDep.get(c.dep);
      if (l) l.push(c);
      else this.byDep.set(c.dep, [c]);
    }
  }

  /**
   * Commune d'une station : par code postal, puis nom, puis proximité du centre.
   * Les CP CEDEX, inconnus de l'API Géo ou incohérents (ex. station 45300010 : CP 45300 mais
   * Parthenay, département 79) retombent sur le nom puis la proximité dans le département.
   */
  match(st: { cp: string; city: string; lat: number; lon: number; depCode?: string | null }): Commune | null {
    const key = cityKey(st.city);
    const cands = (this.byCp.get(st.cp) ?? []).filter((c) => !st.depCode || c.dep === st.depCode);
    const exact = cands.find((c) => c.key === key);
    if (exact) return exact;
    if (cands.length) {
      const partial = key ? cands.filter((c) => c.key.startsWith(key) || key.startsWith(c.key)) : [];
      const best = nearest(partial.length ? partial : cands, st.lat, st.lon)!;
      if (km(best, st.lat, st.lon) <= MAX_CP_KM) return best;
    }
    const dep = st.depCode ?? depFromCp(st.cp);
    const pool = (dep && this.byDep.get(dep)) || this.all;
    const named = key ? pool.filter((c) => c.key === key) : [];
    if (named.length) return nearest(named, st.lat, st.lon);
    const close = nearest(pool, st.lat, st.lon);
    if (close && km(close, st.lat, st.lon) <= MAX_CP_KM) return close;
    // Département lui-même douteux : on se fie aux coordonnées.
    return nearest(this.all, st.lat, st.lon);
  }
}

interface ApiCommune {
  nom: string;
  code: string;
  codesPostaux?: string[];
  centre?: { coordinates: [number, number] };
  codeDepartement: string;
  codeRegion: string;
}

async function geoJson<T>(name: string, path: string): Promise<T> {
  const { data } = await cached(name, { maxAgeMs: 30 * DAY }, async () =>
    (await fetchBytes(`${GEO_API}${path}`, { label: `API Géo ${path.split('?')[0]}`, timeoutMs: 60_000 })).bytes,
  );
  return JSON.parse(data.toString('utf8')) as T;
}

/** Référentiel administratif FR (API Géo, mis en cache 30 jours). */
export async function loadGeoRefs(): Promise<GeoRefs> {
  const [communes, regions, deps] = await Promise.all([
    geoJson<ApiCommune[]>('fr-communes.json', '/communes?fields=nom,code,codesPostaux,centre,codeDepartement,codeRegion&format=json'),
    geoJson<{ code: string; nom: string }[]>('fr-regions.json', '/regions'),
    geoJson<{ code: string; nom: string; codeRegion: string }[]>('fr-departements.json', '/departements'),
  ]);
  return {
    communes: communes
      .filter((c) => c.centre)
      .map((c) => ({
        code: c.code,
        name: c.nom,
        cps: c.codesPostaux ?? [],
        lon: c.centre!.coordinates[0],
        lat: c.centre!.coordinates[1],
        dep: c.codeDepartement,
        region: c.codeRegion,
        key: cityKey(c.nom),
      })),
    regions: regions.map((r) => [r.code, r.nom]),
    deps: deps.map((d) => [d.code, d.nom, d.codeRegion]),
  };
}
