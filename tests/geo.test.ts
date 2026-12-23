import { afterEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_MS, GIVE_UP_MS, REFINE_MS, RETRY_MS, accuracyLabel, isBetterFix, locateBest } from '../src/geo';

describe('isBetterFix / accuracyLabel', () => {
  it('ne remplace que par une position nettement plus précise', () => {
    expect(isBetterFix(null, { lat: 0, lon: 0, accuracy: 5000 })).toBe(true);
    expect(isBetterFix({ lat: 0, lon: 0, accuracy: 100 }, { lat: 0, lon: 0, accuracy: 90 })).toBe(false);
    expect(isBetterFix({ lat: 0, lon: 0, accuracy: 3000 }, { lat: 0, lon: 0, accuracy: 30 })).toBe(true);
  });
  it('libellés', () => {
    expect(accuracyLabel(35.4)).toBe('± 35 m');
    expect(accuracyLabel(2400)).toBe('± 2,4 km');
  });
});

describe('locateBest', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Fausse géolocalisation : renvoie les précisions données, dans l'ordre. */
  function fakeGeo(accuracies: number[]) {
    const calls: PositionOptions[] = [];
    let cleared = false;
    vi.stubGlobal('navigator', {
      geolocation: {
        watchPosition: (ok: PositionCallback, _err: PositionErrorCallback, opts: PositionOptions) => {
          calls.push(opts);
          for (const a of accuracies) if (!cleared) ok({ coords: { latitude: 45, longitude: 5, accuracy: a } } as GeolocationPosition);
          return 1;
        },
        clearWatch: () => {
          cleared = true;
        },
      },
    });
    return { calls, isCleared: () => cleared };
  }

  it('demande la haute précision sans cache, affine puis s’arrête à ≤ 50 m', () => {
    const g = fakeGeo([3000, 2900, 400, 30, 10]);
    const fixes: number[] = [];
    let done: number | null = null;
    locateBest((f) => fixes.push(f.accuracy), (b) => (done = b?.accuracy ?? null), () => {});
    expect(g.calls[0]).toMatchObject({ enableHighAccuracy: true, maximumAge: 0 });
    expect(fixes).toEqual([3000, 400, 30]); // 2900 : pas assez meilleur ; 10 : arrêté avant
    expect(done).toBe(30);
    expect(g.isCleared()).toBe(true);
  });

  it('erreur sans aucune position : message explicite', () => {
    vi.stubGlobal('navigator', {
      geolocation: {
        watchPosition: (_ok: PositionCallback, err: PositionErrorCallback) => {
          err({ code: 1 } as GeolocationPositionError);
          return 1;
        },
        clearWatch: () => {},
      },
    });
    let msg = '';
    locateBest(() => {}, () => {}, (m) => (msg = m));
    expect(msg).toMatch(/refusée/);
  });

  /** Géolocalisation pilotée à la main, comme un téléphone qui répond quand il veut. */
  function manual(userAgent = '') {
    vi.useFakeTimers();
    const watches: { ok: PositionCallback; err: PositionErrorCallback }[] = [];
    const network: { ok: PositionCallback; err: PositionErrorCallback }[] = [];
    vi.stubGlobal('navigator', {
      userAgent,
      maxTouchPoints: 5,
      geolocation: {
        watchPosition: (ok: PositionCallback, err: PositionErrorCallback) => watches.push({ ok, err }),
        getCurrentPosition: (ok: PositionCallback, err: PositionErrorCallback) => void network.push({ ok, err }),
        clearWatch: () => {},
      },
    });
    const log = { fixes: [] as number[], done: 0, errors: [] as string[] };
    const stop = locateBest((f) => log.fixes.push(f.accuracy), () => log.done++, (m) => log.errors.push(m));
    const pos = (accuracy: number) => ({ coords: { latitude: 45, longitude: 5, accuracy } }) as GeolocationPosition;
    const error = (code: number) => ({ code }) as GeolocationPositionError;
    return { watches, network, log, stop, pos, error };
  }

  it('autorisation accordée tard : la position est bien prise', () => {
    const m = manual();
    vi.advanceTimersByTime(REFINE_MS + 10_000);
    expect(m.log).toMatchObject({ done: 0, errors: [] });
    m.watches[0]!.ok(m.pos(20));
    expect(m.log).toEqual({ fixes: [20], done: 1, errors: [] });
  });
  it('erreur passagère (Safari iOS) : nouvel essai', () => {
    const m = manual();
    m.watches[0]!.err(m.error(2));
    expect(m.log.errors).toEqual([]);
    vi.advanceTimersByTime(RETRY_MS);
    expect(m.watches).toHaveLength(2);
    m.watches[1]!.ok(m.pos(15));
    expect(m.log).toEqual({ fixes: [15], done: 1, errors: [] });
  });
  it('GPS muet : position réseau en secours, puis fin de l’affinage', () => {
    const m = manual();
    vi.advanceTimersByTime(FALLBACK_MS);
    m.network[0]!.ok(m.pos(800));
    expect(m.log.fixes).toEqual([800]);
    vi.advanceTimersByTime(REFINE_MS);
    expect(m.log).toEqual({ fixes: [800], done: 1, errors: [] });
  });
  it('aucune réponse : un message, jamais un échec muet', () => {
    const m = manual();
    vi.advanceTimersByTime(GIVE_UP_MS);
    expect(m.log.done).toBe(1);
    expect(m.log.errors).toHaveLength(1);
    expect(m.log.errors[0]).toMatch(/trop de temps/);
  });
  it('erreurs répétées : abandon avec message', () => {
    const m = manual();
    m.watches[0]!.err(m.error(2));
    m.network[0]!.err(m.error(2));
    for (let k = 1; k < 4; k++) {
      vi.advanceTimersByTime(RETRY_MS);
      m.watches[k]!.err(m.error(2));
    }
    expect(m.log.done).toBe(1);
    expect(m.log.errors[0]).toMatch(/indisponible/);
  });
  it('refus sur iPhone : indique les réglages, sans réessayer', () => {
    const m = manual('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
    m.watches[0]!.err(m.error(1));
    vi.advanceTimersByTime(GIVE_UP_MS);
    expect(m.watches).toHaveLength(1);
    expect(m.log.errors).toHaveLength(1);
    expect(m.log.errors[0]).toMatch(/Sites web Safari/);
  });
  it('arrêt par l’utilisateur : aucun message ensuite', () => {
    const m = manual();
    m.stop();
    vi.advanceTimersByTime(GIVE_UP_MS);
    m.watches[0]!.ok(m.pos(10));
    expect(m.log).toEqual({ fixes: [], done: 1, errors: [] });
  });
});
