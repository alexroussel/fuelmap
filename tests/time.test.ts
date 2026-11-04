import { describe, expect, it } from 'vitest';
import { fromEpochMinutes, toEpochMinutes, zonedLocalToEpoch } from '../shared/time';

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

describe('zonedLocalToEpoch (Europe/Paris)', () => {
  it('hiver : UTC+1', () => {
    expect(iso(zonedLocalToEpoch('2026-11-03 00:01:00'))).toBe('2026-11-02T23:01:00.000Z');
  });

  it('été : UTC+2', () => {
    expect(iso(zonedLocalToEpoch('2026-07-14 12:00:00'))).toBe('2026-07-14T10:00:00.000Z');
  });

  it("ignore le faux suffixe +00:00 du flux JSON (l'heure est locale)", () => {
    // Station 58240003 : XML maj="2026-11-03 00:01:00", JSON gazole_maj="2026-11-03T00:01:00+00:00".
    expect(zonedLocalToEpoch('2026-11-03T00:01:00+00:00')).toBe(zonedLocalToEpoch('2026-11-03 00:01:00'));
  });

  it('formats XML instantané et quotidien', () => {
    expect(zonedLocalToEpoch('2026-11-02T09:46:00')).toBe(zonedLocalToEpoch('2026-11-02 09:46:00'));
    expect(iso(zonedLocalToEpoch('2026-11-02 09:46'))).toBe('2026-11-02T08:46:00.000Z');
  });

  it("passages à l'heure d'été / d'hiver", () => {
    // 29/03/2026 : 02:00 -> 03:00 ; 25/10/2026 : 03:00 -> 02:00
    expect(iso(zonedLocalToEpoch('2026-03-29 01:30:00'))).toBe('2026-03-29T00:30:00.000Z');
    expect(iso(zonedLocalToEpoch('2026-03-29 03:30:00'))).toBe('2026-03-29T01:30:00.000Z');
    expect(iso(zonedLocalToEpoch('2026-10-25 04:00:00'))).toBe('2026-10-25T03:00:00.000Z');
    expect(iso(zonedLocalToEpoch('2026-10-24 23:00:00'))).toBe('2026-10-24T21:00:00.000Z');
  });

  it('autre fuseau (Espagne péninsulaire, Canaries)', () => {
    expect(iso(zonedLocalToEpoch('2026-11-03 21:20:45', 'Europe/Madrid'))).toBe('2026-11-03T20:20:45.000Z');
    expect(iso(zonedLocalToEpoch('2026-11-03 21:20:45', 'Atlantic/Canary'))).toBe('2026-11-03T21:20:45.000Z');
  });

  it('valeurs vides ou illisibles', () => {
    expect(zonedLocalToEpoch(null)).toBeNull();
    expect(zonedLocalToEpoch('')).toBeNull();
    expect(zonedLocalToEpoch('03/11/2026 21:20')).toBeNull();
  });
});

describe('minutes epoch', () => {
  it('aller-retour', () => {
    const t = Date.UTC(2026, 10, 3, 20, 16);
    expect(fromEpochMinutes(toEpochMinutes(t))).toBe(t);
  });
});
