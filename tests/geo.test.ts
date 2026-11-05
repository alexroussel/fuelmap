import { afterEach, describe, expect, it, vi } from 'vitest';
import { accuracyLabel, isBetterFix, locateBest } from '../src/geo';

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
  afterEach(() => vi.unstubAllGlobals());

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
});
