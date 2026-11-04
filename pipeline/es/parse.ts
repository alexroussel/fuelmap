import { isPlausiblePrice } from '../../shared/fuels';
import type { DayHours, Hours } from '../../shared/schema';
import { zonedLocalToEpoch } from '../../shared/time';
import type { RawStation } from '../model';
import { ES_OTHER_FIELDS, ES_TILE_FIELDS, esNumber } from './fuels';

/** Enregistrement de `ListaEESSPrecio` (noms de champs exacts du ministère, cf. docs/SOURCES.md §3). */
export type EsRecord = Record<string, string | undefined>;

export interface EsResponse {
  Fecha?: string;
  ListaEESSPrecio?: EsRecord[];
  ResultadoConsulta?: string;
}

const DAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const CLOCK = /^(\d{1,2}):(\d{2})$/;

const minutes = (s: string): number | null => {
  const m = CLOCK.exec(s.trim());
  if (!m) return null;
  const v = +m[1]! * 60 + +m[2]!;
  return +m[1]! <= 24 && +m[2]! < 60 && v <= 1440 ? v : null;
};

/**
 * Horaires du champ `Horario` : groupes « jours: plages » séparés par « ; ».
 *   "L-D: 24H"  |  "L-V: 06:00-22:00; S-D: 07:00-22:00"  |  "D: 08:00-14:00 y 16:00-21:00"
 * Jours L M X J V S D (lundi → dimanche), plage « 23:59 » ou « 24H » = journée entière.
 * Les jours non cités restent inconnus (ex. « L: 24H », fréquent, ne dit rien des autres jours).
 */
export function parseEsHours(raw: string | undefined): Hours | null {
  if (!raw?.trim()) return null;
  const days: DayHours[] = [null, null, null, null, null, null, null];
  let known = 0;
  for (const group of raw.split(';')) {
    const m = /^\s*([LMXJVSD])(?:\s*-\s*([LMXJVSD]))?\s*:\s*(.+?)\s*$/.exec(group);
    if (!m) continue;
    const from = DAYS.indexOf(m[1]!);
    const to = m[2] ? DAYS.indexOf(m[2]) : from;
    let slots: [number, number][] | null = [];
    if (/^24\s*H$/i.test(m[3]!)) slots = [[0, 1440]];
    else {
      for (const part of m[3]!.split(/\s+y\s+/i)) {
        const [a, b] = part.split('-').map((x) => minutes(x));
        if (a === null || b === null || a === undefined || b === undefined || a === b) {
          slots = null;
          break;
        }
        slots.push([a, b === 1439 ? 1440 : b]);
      }
    }
    if (!slots?.length) continue;
    for (let d = from; d <= (to >= from ? to : to + 7); d++) {
      days[d % 7] = slots;
      known++;
    }
  }
  return known ? { days } : null;
}

/** "03/11/2026 21:20:45" (heure de Madrid) -> epoch ms. */
export function parseEsDate(fecha: string | undefined): number | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(fecha?.trim() ?? '');
  if (!m) return null;
  return zonedLocalToEpoch(`${m[3]}-${m[2]}-${m[1]} ${m[4]!.padStart(2, '0')}:${m[5]}:${m[6] ?? '00'}`, 'Europe/Madrid');
}

/**
 * Convertit la réponse du ministère. Le flux n'a pas d'heure par prix (une seule heure d'extraction,
 * `Fecha`) ni de ruptures : `at` reste null et `ruptures` vide (affichés « non communiqué »).
 */
export function parseEsResponse(json: EsResponse): { stations: RawStation[]; sourceAt: number | null; warnings: string[] } {
  const list = json.ListaEESSPrecio;
  if (!Array.isArray(list)) throw new Error(`ES : réponse inattendue (${json.ResultadoConsulta ?? 'pas de liste'})`);
  const warnings: string[] = [];
  const stations: RawStation[] = [];
  let skipped = 0;
  let restricted = 0;
  for (const r of list) {
    const id = Number(r.IDEESS);
    const lat = esNumber(r.Latitud);
    const lon = esNumber(r['Longitud (WGS84)']);
    if (!id || lat === null || lon === null || (lat === 0 && lon === 0)) {
      skipped++;
      continue;
    }
    // Vente réservée (coopératives, flottes) : pas accessible au public.
    if (r['Tipo Venta'] === 'R') {
      restricted++;
      continue;
    }
    const prices: RawStation['prices'] = {};
    for (const [fuel, fields] of ES_TILE_FIELDS) {
      for (const f of fields) {
        const p = esNumber(r[f]);
        if (p !== null && isPlausiblePrice(p)) {
          prices[fuel] = { price: p, at: null };
          break;
        }
      }
    }
    const other: [string, number][] = [];
    for (const [field, label] of ES_OTHER_FIELDS) {
      const p = esNumber(r[field]);
      if (p !== null && p > 0 && p < 40) other.push([label, p]);
    }
    const name = (r['Rótulo'] ?? '').trim().replace(/\s+/g, ' ');
    stations.push({
      id,
      lat,
      lon,
      addr: (r['Dirección'] ?? '').trim(),
      cp: (r['C.P.'] ?? '').trim(),
      city: (r.Municipio ?? r.Localidad ?? '').trim(),
      highway: false,
      automate24: false,
      depCode: (r.IDProvincia ?? '').trim() || null,
      regionCode: (r.IDCCAA ?? '').trim() || null,
      prices,
      ruptures: {},
      hours: parseEsHours(r.Horario),
      services: [],
      ...(name ? { sourceName: name } : {}),
      ...(other.length ? { other } : {}),
      ...(r.IDMunicipio ? { sourceCommune: { code: r.IDMunicipio.trim(), name: (r.Municipio ?? '').trim() } } : {}),
    });
  }
  if (skipped) warnings.push(`${skipped} station(s) sans identifiant ou coordonnées ignorée(s)`);
  if (restricted) warnings.push(`${restricted} station(s) à vente réservée ignorée(s)`);
  return { stations, sourceAt: parseEsDate(json.Fecha), warnings };
}
