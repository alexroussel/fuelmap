import { describe, expect, it } from 'vitest';
import { deployDecision } from '../pipeline/ci/should-deploy';
import type { Meta } from '../shared/schema';

const now = Date.parse('2026-11-04T14:00:00Z');
const meta = (sourceAt: string, generatedAt = '2026-11-04T13:40:00Z', status: 'ok' | 'stale' = 'ok'): Meta => ({
  schema: 1,
  generatedAt,
  countries: {
    FR: { status, source: 'ods-json', sourceAt, fetchedAt: generatedAt, stations: 9823, withPrice: 9306, branded: 9174 },
  },
});

describe('deployDecision', () => {
  const live = meta('2026-11-04T13:30:00Z');

  it('push / lancement manuel : toujours', () => {
    expect(deployDecision('push', live, live, now).deploy).toBe(true);
    expect(deployDecision('workflow_dispatch', live, live, now).deploy).toBe(true);
  });
  it('cron : déploie si le flux a changé', () => {
    expect(deployDecision('schedule', meta('2026-11-04T13:50:00Z'), live, now)).toEqual({ deploy: true, reason: 'nouvelles données' });
  });
  it('cron : déploie si le statut change (passage en secours)', () => {
    expect(deployDecision('schedule', meta('2026-11-04T13:30:00Z', undefined, 'stale'), live, now).deploy).toBe(true);
  });
  it('cron : ne redéploie pas des données identiques', () => {
    expect(deployDecision('schedule', meta('2026-11-04T13:30:00Z', '2026-11-04T14:00:00Z'), live, now).deploy).toBe(false);
  });
  it('cron : redéploie quand même au-delà de 3 h', () => {
    const old = meta('2026-11-04T09:00:00Z', '2026-11-04T10:30:00Z');
    expect(deployDecision('schedule', meta('2026-11-04T09:00:00Z'), old, now).deploy).toBe(true);
  });
  it('site injoignable ou format changé', () => {
    expect(deployDecision('schedule', live, null, now).deploy).toBe(true);
    expect(deployDecision('schedule', live, { ...live, schema: 0 }, now).deploy).toBe(true);
  });
});
