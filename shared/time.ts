const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** Décalage (ms) du fuseau `timeZone` par rapport à UTC à l'instant `epochMs`. */
export function tzOffsetMs(epochMs: number, timeZone: string): number {
  const parts: Record<string, number> = {};
  for (const p of formatter(timeZone).formatToParts(new Date(epochMs))) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  const asUtc = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!);
  return asUtc - Math.floor(epochMs / 1000) * 1000;
}

const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/;

/**
 * Convertit une date-heure *locale* ("2026-11-03 00:01:00", "2026-11-03T00:01:00",
 * "2026-11-03T00:01:00+00:00") en epoch ms, en interprétant l'heure dans `timeZone`.
 * Tout suffixe de fuseau est volontairement IGNORÉ : le flux JSON FR marque en "+00:00"
 * des heures qui sont en réalité celles de Paris (cf. DECISIONS.md D5).
 */
export function zonedLocalToEpoch(local: string | null | undefined, timeZone = 'Europe/Paris'): number | null {
  if (!local) return null;
  const m = LOCAL_RE.exec(local.trim());
  if (!m) return null;
  const guess = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0));
  if (Number.isNaN(guess)) return null;
  const off1 = tzOffsetMs(guess, timeZone);
  let t = guess - off1;
  const off2 = tzOffsetMs(t, timeZone);
  if (off2 !== off1) t = guess - off2;
  return t;
}

/** Les fichiers publiés stockent les instants en minutes depuis l'epoch (entier compact). */
export const toEpochMinutes = (ms: number): number => Math.round(ms / 60000);
export const fromEpochMinutes = (min: number): number => min * 60000;
