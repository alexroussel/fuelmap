import type { CountryMeta } from '../../shared/schema';
import { ago, int } from '../format';

export const STALE_DATA_MS = 3600e3;

export interface LiveState {
  busy: boolean;
  error: string | null;
  /** Dernier rafraîchissement direct réussi. */
  at: number | null;
  fetched: number;
  changed: number;
}

interface Props {
  country: string;
  meta: CountryMeta;
  live: LiveState | null;
  /** null : rafraîchissement direct non disponible (pays sans API navigateur). */
  onLive: (() => void) | null;
  /** Message si la zone affichée est trop grande pour un rafraîchissement direct. */
  liveBlocked: string | null;
  /** Appareil hors ligne : données servies par le cache du service worker. */
  offline: boolean;
}

/** Bandeau de fraîcheur : heure du flux source, avertissement au-delà d'1 h, bouton « Rafraîchir en direct ». */
export function Freshness({ country, meta, live, onLive, liveBlocked, offline }: Props) {
  const ref = meta.sourceAt ?? meta.fetchedAt;
  const old = Date.now() - Date.parse(ref) > STALE_DATA_MS;
  const warn = old || offline || meta.status !== 'ok';
  return (
    <div class={`freshness ${warn ? 'warn-box' : ''}`} role={warn ? 'alert' : undefined}>
      <p>
        {country} · {country === 'ES' ? 'flux du ministère, extrait' : 'flux officiel :'} {ago(ref)}
        {meta.status === 'fallback' && <> · source de secours</>}
        {meta.status === 'stale' && <> · sources indisponibles, dernières données valides</>}
      </p>
      {offline ? (
        <p>Hors ligne : affichage des dernières données enregistrées sur cet appareil.</p>
      ) : (
        old && <p>Données de plus d'1 h : la mise à jour automatique est en retard.</p>
      )}
      {onLive && !offline && (
        <p class="live">
          <button type="button" onClick={onLive} disabled={!!live?.busy || !!liveBlocked} title={liveBlocked ?? 'Interroge directement l’API officielle'}>
            {live?.busy ? 'Rafraîchissement…' : 'Rafraîchir en direct'}
          </button>
          <span class="muted">
            {live?.error
              ? live.error
              : liveBlocked
                ? liveBlocked
                : live?.at
                  ? `zone affichée à ${new Date(live.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} · ${int(live.fetched)} stations, ${int(live.changed)} modifiée(s)`
                  : 'prix de la zone affichée'}
          </span>
        </p>
      )}
    </div>
  );
}
