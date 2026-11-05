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
/** Durée maximale d'affinage. */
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

const GEO_ERRORS: Record<number, string> = {
  1: 'Géolocalisation refusée : autorisez-la pour ce site dans le navigateur.',
  2: 'Position indisponible (localisation de l’appareil désactivée ?).',
  3: 'La géolocalisation a pris trop de temps.',
};

/**
 * Suit la position en haute précision : `onFix` à la première position puis à chaque amélioration
 * nette, `onDone` à la fin (précision suffisante ou délai écoulé). Renvoie une fonction d'arrêt.
 */
export function locateBest(onFix: (f: Fix) => void, onDone: (best: Fix | null) => void, onError: (msg: string) => void): () => void {
  if (!navigator.geolocation) {
    onError('Géolocalisation non disponible sur cet appareil.');
    return () => {};
  }
  let best: Fix | null = null;
  let stopped = false;
  // Déclarés avant le suivi : une réponse peut arriver avant le retour de watchPosition.
  let id: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (id !== null) navigator.geolocation.clearWatch(id);
    if (timer !== null) clearTimeout(timer);
    onDone(best);
  };
  id = navigator.geolocation.watchPosition(
    (pos) => {
      if (stopped) return;
      const fix ={ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy };
      if (isBetterFix(best, fix)) {
        best = fix;
        onFix(fix);
      }
      if (fix.accuracy <= GOOD_ACCURACY_M) stop();
    },
    (err) => {
      // Une erreur après une première position (ex. délai) n'annule pas ce qu'on a déjà.
      if (!best) onError(GEO_ERRORS[err.code] ?? 'Géolocalisation impossible.');
      stop();
    },
    { enableHighAccuracy: true, timeout: REFINE_MS, maximumAge: 0 },
  );
  if (stopped) navigator.geolocation.clearWatch(id);
  else timer = setTimeout(stop, REFINE_MS);
  return stop;
}
