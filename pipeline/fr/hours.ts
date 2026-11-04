import type { DayHours, Hours } from '../../shared/schema';

/** Forme commune aux deux sources FR (JSON converti depuis le XML, et XML) avant interprétation. */
export interface RawDay {
  /** 1 = lundi … 7 = dimanche */
  id: number;
  closed: boolean;
  slots: [string, string][];
}

/** "08.00" / "8:30" / "24.00" -> minutes depuis minuit ; null si illisible. */
export function parseClock(s: string | undefined): number | null {
  const m = /^(\d{1,2})[.:h](\d{2})$/.exec((s ?? '').trim());
  if (!m) return null;
  const h = +m[1]!;
  const min = +m[2]!;
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return null;
  return h * 60 + min;
}

/**
 * Interprète les jours bruts. Les données sources sont souvent incohérentes (SOURCES §1.1) :
 * - `ferme` positionné -> fermé ce jour-là, quelles que soient les plages ;
 * - plage d'ouverture == fermeture (ex. "01.00-01.00") -> plage ignorée ;
 * - jour ouvert sans aucune plage exploitable -> inconnu (null), jamais "ouvert" par défaut.
 * Renvoie null si aucun jour n'est exploitable.
 */
export function interpretDays(days: RawDay[]): Hours | null {
  const out: DayHours[] = [null, null, null, null, null, null, null];
  let known = 0;
  for (const d of days) {
    if (d.id < 1 || d.id > 7) continue;
    if (d.closed) {
      out[d.id - 1] = 0;
      known++;
      continue;
    }
    const slots: [number, number][] = [];
    for (const [o, f] of d.slots) {
      const open = parseClock(o);
      const close = parseClock(f);
      if (open === null || close === null || open === close) continue;
      slots.push([open, close]);
    }
    if (slots.length) {
      slots.sort((a, b) => a[0] - b[0]);
      out[d.id - 1] = slots;
      known++;
    }
  }
  return known ? { days: out } : null;
}

type MaybeArray<T> = T | T[] | undefined | null;
const arr = <T>(v: MaybeArray<T>): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

interface OdsHoraires {
  '@automate-24-24'?: string;
  jour?: MaybeArray<{
    '@id'?: string;
    '@ferme'?: string;
    horaire?: MaybeArray<{ '@ouverture'?: string; '@fermeture'?: string }>;
  }>;
}

/** Champ `horaires` du flux JSON : chaîne JSON issue d'une conversion XML -> JSON (`@` = attribut). */
export function parseOdsHours(raw: string | null | undefined): Hours | null {
  if (!raw) return null;
  let h: OdsHoraires;
  try {
    h = JSON.parse(raw) as OdsHoraires;
  } catch {
    return null;
  }
  const days: RawDay[] = arr(h.jour).map((j) => ({
    id: Number(j['@id']),
    closed: j['@ferme'] === '1',
    // `horaire` est un objet pour une plage, un tableau pour plusieurs.
    slots: arr(j.horaire).map((s) => [s['@ouverture'] ?? '', s['@fermeture'] ?? ''] as [string, string]),
  }));
  return interpretDays(days);
}
