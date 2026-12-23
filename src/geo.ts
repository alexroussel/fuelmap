/**
 * Géolocalisation « Autour de moi ». En basse précision ou avec une position en cache, le navigateur
 * répond souvent avec une position réseau (IP, Wi-Fi) à plusieurs kilomètres près. On demande donc
 * la haute précision (GPS sur mobile), sans cache, et on affine pendant quelques secondes : la
 * première réponse est souvent grossière, les suivantes deviennent précises.
 */
export interface Fix {
  lat: number;
  lon: number;
  /** Rayon d'incertitude en mètres (fourni par le navigateur). */
  accuracy: number;
}

/** Précision jugée suffisante : on arrête d'affiner. */
export const GOOD_ACCURACY_M = 50;
/** Durée maximale d'affinage après la première position. */
export const REFINE_MS = 20_000;
/** Au-delà, la position vient probablement du réseau / de l'IP : on prévient l'utilisateur. */
export const COARSE_ACCURACY_M = 1000;

/** Une nouvelle position remplace la précédente si elle est nettement plus précise. */
export function isBetterFix(prev: Fix | null, next: Fix): boolean {
  return !prev || next.accuracy < prev.accuracy * 0.7;
}

export function accuracyLabel(accuracy: number): string {
  return accuracy < 1000 ? `± ${Math.round(accuracy)} m` : `± ${(accuracy / 1000).toFixed(1).replace('.', ',')} km`;
}

/** Sans position après ce délai, on demande aussi une position réseau, plus rapide à obtenir. */
export const FALLBACK_MS = 8_000;
/** Abandon sans aucune position. Large : le temps passé devant la demande d'autorisation compte. */
export const GIVE_UP_MS = 60_000;
/** Nouvel essai après une erreur passagère, fréquente sur Safari iOS au réveil du GPS. */
export const RETRY_MS = 1_500;
const MAX_TRIES = 4;

const DENIED = 1;

/** iPhone et iPad (qui se présente comme un Mac, mais tactile). */
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent ?? '') || (/Macintosh/.test(navigator.userAgent ?? '') && navigator.maxTouchPoints > 1);

function errorMessage(code: number): string {
  if (code === DENIED) {
    return isIos()
      ? 'Localisation refusée. Dans Réglages › Confidentialité et sécurité › Service de localisation, activez le service et autorisez « Sites web Safari ». Puis, dans Safari, ouvrez le menu de la page › Réglages du site web › Position › Autoriser.'
      : 'Géolocalisation refusée : autorisez-la pour ce site dans le navigateur.';
  }
  if (code === 2) return 'Position indisponible (localisation de l’appareil désactivée ?). Réessayez dans un instant.';
  return 'La géolocalisation a pris trop de temps. Réessayez, si possible à l’extérieur.';
}

/**
 * Suit la position en haute précision : `onFix` à la première position puis à chaque amélioration
 * nette, `onDone` à la fin (précision suffisante ou délai écoulé). Seul un refus arrête tout de
 * suite ; les autres erreurs sont réessayées, avec une position réseau en secours. Un échec appelle
 * toujours `onError`. Renvoie une fonction d'arrêt.
 */
export function locateBest(onFix: (f: Fix) => void, onDone: (best: Fix | null) => void, onError: (msg: string) => void): () => void {
  const geo = navigator.geolocation;
  if (!geo) {
    onError('Géolocalisation non disponible sur cet appareil.');
    return () => {};
  }
  let best: Fix | null = null;
  let stopped = false;
  let id: number | null = null;
  let tries = 0;
  let fallback: 'no' | 'pending' | 'failed' = 'no';
  let lastError = 3;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const later = (fn: () => void, ms: number) => timers.push(setTimeout(() => !stopped && fn(), ms));

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (id !== null) geo.clearWatch(id);
    timers.forEach(clearTimeout);
    onDone(best);
  };
  const fail = (code: number) => {
    if (stopped) return;
    if (!best) onError(errorMessage(code));
    stop();
  };
  const receive = (pos: GeolocationPosition) => {
    if (stopped) return;
    const fix = { lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy };
    // L'affinage se compte à partir de la première position, pas de la demande d'autorisation.
    if (!best) later(stop, REFINE_MS);
    if (isBetterFix(best, fix)) {
      best = fix;
      onFix(fix);
    }
    if (fix.accuracy <= GOOD_ACCURACY_M) stop();
  };
  const giveUpIfExhausted = () => {
    if (!best && tries >= MAX_TRIES && fallback === 'failed') fail(lastError);
  };
  const askNetwork = () => {
    if (best || fallback !== 'no') return;
    fallback = 'pending';
    geo.getCurrentPosition(
      receive,
      (err) => {
        fallback = 'failed';
        if (err.code === DENIED) fail(DENIED);
        else giveUpIfExhausted();
      },
      { enableHighAccuracy: false, timeout: REFINE_MS, maximumAge: 60_000 },
    );
  };
  const watch = () => {
    tries++;
    const current = geo.watchPosition(
      receive,
      (err) => {
        if (stopped) return;
        if (err.code === DENIED) return fail(DENIED);
        // Une erreur après une première position n'annule pas ce qu'on a déjà.
        if (best) return;
        lastError = err.code;
        askNetwork();
        if (tries < MAX_TRIES) {
          later(() => {
            if (best) return;
            if (id !== null) geo.clearWatch(id);
            watch();
          }, RETRY_MS);
        } else giveUpIfExhausted();
      },
      { enableHighAccuracy: true, timeout: REFINE_MS, maximumAge: 0 },
    );
    id = current;
    // Une réponse peut arriver avant le retour de watchPosition.
    if (stopped) geo.clearWatch(current);
  };

  watch();
  if (!stopped) {
    later(askNetwork, FALLBACK_MS);
    later(() => !best && fail(lastError), GIVE_UP_MS);
  }
  return stop;
}
