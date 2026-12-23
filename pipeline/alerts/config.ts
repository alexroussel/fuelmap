// Configuration des alertes (D57) : texte simple, une alerte par ligne.
//   sujet = carburants-x7k2…           sujet ntfy, à garder secret
//   gazole 1,75 Toulouse (31) 10 km    carburant, prix maximal, commune (département), rayon
import { TILE_FUELS, isPlausiblePrice, type FuelCode } from '../../shared/fuels';
import type { ZonesFile } from '../../shared/schema';
import { fold } from '../../shared/text';

export interface Rule {
  /** Numéro de ligne dans la configuration : seul repère écrit dans les journaux, qui sont publics. */
  line: number;
  fuel: FuelCode;
  /** Seuil en millièmes d'euro. */
  max: number;
  place: { code: string; name: string; lat: number; lon: number };
  km: number;
}

export interface Config {
  topic: string | null;
  token: string | null;
  rules: Rule[];
  errors: { line: number; text: string }[];
}

export const DEFAULT_KM = 10;
export const MAX_KM = 50;

const ALIAS: Record<string, FuelCode> = { DIESEL: 'gazole', B7: 'gazole', GPL: 'gplc', ...Object.fromEntries(TILE_FUELS.map((f) => [f.toUpperCase(), f])) };

function findPlace(text: string, z: ZonesFile): Rule['place'] | string {
  const m = /^(.*?)\s*(?:\(([^)]+)\))?$/.exec(text)!;
  const dep = m[2]?.trim().toUpperCase();
  const name = fold(m[1]);
  const hits = z.communes.filter((c) => fold(c[1]) === name && (!dep || c[2] === dep));
  if (!hits.length) return `commune introuvable « ${text} » (elle doit avoir au moins une station)`;
  if (hits.length > 1) return `plusieurs communes « ${text} », précisez le département : ${hits.map((c) => `(${c[2]})`).join(' ')}`;
  const c = hits[0]!;
  return { code: c[0], name: c[1], lat: c[3] / 1e5, lon: c[4] / 1e5 };
}

export function parseConfig(text: string, z: ZonesFile): Config {
  const out: Config = { topic: null, token: null, rules: [], errors: [] };
  text.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((raw, k) => {
    const line = k + 1;
    const s = raw.replace(/#.*$/, '').trim();
    const fail = (t: string) => out.errors.push({ line, text: t });
    if (!s) return;
    const kv = /^(sujet|jeton)\s*=\s*(\S+)$/i.exec(s);
    if (kv) {
      if (kv[1]!.toLowerCase() === 'jeton') out.token = kv[2]!;
      // Le sujet fait office de mot de passe : court, il se devine.
      else if (/^[A-Za-z0-9_-]{16,64}$/.test(kv[2]!)) out.topic = kv[2]!;
      else fail('sujet invalide : 16 à 64 lettres, chiffres, tirets');
      return;
    }
    const r = /^(\S+)\s+(\d+(?:[.,]\d+)?)\s*€?\s+(.+?)(?:\s+(\d+)\s*km)?$/i.exec(s);
    if (!r) return fail('ligne non comprise, exemple : gazole 1,75 Toulouse (31) 10 km');
    const fuel = ALIAS[r[1]!.toUpperCase()];
    if (!fuel) return fail(`carburant inconnu « ${r[1]} » : ${TILE_FUELS.join(', ')}`);
    const price = Number(r[2]!.replace(',', '.'));
    if (!isPlausiblePrice(price)) return fail(`prix improbable « ${r[2]} »`);
    const km = r[4] ? Number(r[4]) : DEFAULT_KM;
    if (km < 1 || km > MAX_KM) return fail(`rayon entre 1 et ${MAX_KM} km`);
    const place = findPlace(r[3]!, z);
    if (typeof place === 'string') return fail(place);
    out.rules.push({ line, fuel, max: Math.round(price * 1000), place, km });
  });
  if (!out.topic && !out.errors.length) out.errors.push({ line: 0, text: 'ligne « sujet = … » absente' });
  return out;
}
