import type { DayHours, Hours } from '../shared/schema';

export const DAY_NAMES = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const WD: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

/** Jour (0 = lundi) et minute du jour à Paris pour l'instant `now`. */
export function parisClock(now: number): { day: number; minute: number } {
  const p = Object.fromEntries(fmt.formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  return { day: WD[p.weekday!] ?? 0, minute: Number(p.hour) * 60 + Number(p.minute) };
}

/** Provinces des Canaries : une heure de moins qu'à Madrid et Paris. */
const CANARIES = new Set(['35', '38']);

/** Instant à passer à `openState` pour une station : décalé d'une heure aux Canaries. */
export const stationNow = (country: string, zone: string, now: number): number => (country === 'ES' && CANARIES.has(zone) ? now - 3600e3 : now);

export type OpenState = 'open' | 'closed' | 'unknown';

/**
 * Boutique ouverte à `now` ? Gère les plages après minuit (ex. 06:00–02:00, qui déborde sur le
 * lendemain). « unknown » si les horaires du jour ne sont pas communiqués (cf. SOURCES §1.1).
 */
export function openState(hours: Hours | null | undefined, now: number): OpenState {
  if (!hours) return 'unknown';
  const { day, minute } = parisClock(now);
  const slots = (d: DayHours) => (Array.isArray(d) ? d : []);
  const today = hours.days[day];
  const yesterday = hours.days[(day + 6) % 7];
  // Plage de la veille qui déborde après minuit.
  for (const [o, c] of slots(yesterday ?? null)) if (c < o && minute < c) return 'open';
  if (today === null || today === undefined) return 'unknown';
  if (today === 0) return 'closed';
  for (const [o, c] of today) {
    if (c > o ? minute >= o && minute < c : minute >= o) return 'open';
  }
  return 'closed';
}

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export function formatDay(d: DayHours | undefined): string {
  if (d === null || d === undefined) return 'non communiqué';
  if (d === 0) return 'fermé';
  if (d.length === 1 && d[0]![0] === 0 && d[0]![1] >= 1439) return '24 h/24';
  return d.map(([o, c]) => `${hhmm(o)}–${hhmm(c)}`).join(', ');
}
