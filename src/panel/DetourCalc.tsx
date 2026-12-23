import { BRAND_BY_ID } from '../../shared/brands';
import type { ZonesFile } from '../../shared/schema';
import type { StationTable } from '../data';
import { MAX_USE, detourText, tripLabel, type Detours, type Trip } from '../detour';
import { fillLabel, fillValue, type Fill } from '../fill';
import { useAmount } from './useAmount';

interface Props {
  table: StationTable;
  zones: ZonesFile;
  fill: Fill;
  trip: Trip;
  onTrip: (t: Trip) => void;
  detours: Detours | null;
  onPick: (i: number) => void;
  road: { busy: boolean; error: string | null; run: () => void };
}

/** Rentabilité du détour (D55) : consommation, et station la plus avantageuse trajet compris. */
export function DetourCalc({ table: t, zones, fill, trip, onTrip, detours, onPick, road }: Props) {
  const use = useAmount(trip.use, (n) => onTrip({ ...trip, use: n }), MAX_USE);
  const best = detours?.best;
  return (
    <div class="detour">
      <h3>Trajet compris</h3>
      <div class="calc-row">
        <label class="use">
          <span class="input-wrap">
            <input {...use.props} aria-label="Consommation en litres aux 100 km" />
          </span>
          L/100 km
        </label>
        <div class="sort" role="group" aria-label="Trajet compté">
          {[false, true].map((back) => (
            <button type="button" key={String(back)} class={trip.back === back ? 'active' : ''} aria-pressed={trip.back === back} onClick={() => onTrip({ ...trip, back })}>
              {back ? 'Aller-retour' : 'Aller'}
            </button>
          ))}
        </div>
      </div>
      {use.invalid ? (
        <p class="small warn">Entrez une consommation entre 0 et {MAX_USE}.</p>
      ) : detours && best ? (
        <>
          <button type="button" class="best" onClick={() => onPick(best.i)}>
            <span>
              <span class="small muted">Le plus rentable</span>
              <b>{BRAND_BY_ID.get(t.brands[t.brand[best.i]!]!)?.label}</b>
              <span class="small muted">
                {zones.communes[t.commune[best.i]!]?.[1] ?? ''} · {tripLabel(best)}
                {trip.back ? ' aller-retour' : ''}
              </span>
            </span>
            <span>
              <b>{fillValue(fill, best.result)}</b>
              <span class={`small ${best.gain > 0 ? 'good' : 'muted'}`}>{best.i === detours.nearest.i ? 'la plus proche' : detourText(fill, best.gain)}</span>
            </span>
          </button>
          <p class="small muted">
            {fillLabel(fill)}, carburant du trajet {fill.by === 'liters' ? 'ajouté' : 'déduit'}. {detours.road ? 'Durée sans trafic.' : 'Distance estimée.'}
          </p>
          {detours.road ? (
            <p class="small muted">
              Par la route : FOSSGIS, OSRM, ©{' '}
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
                OpenStreetMap
              </a>{' '}
              (
              <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">
                corriger la carte
              </a>
              ).
            </p>
          ) : (
            <>
              <button type="button" class="road-btn" onClick={road.run} disabled={road.busy}>
                {road.busy ? 'Calcul en cours…' : 'Calculer par la route'}
              </button>
              <p class={`small ${road.error ? 'warn' : 'muted'}`} aria-live="polite">
                {road.error
                  ? `Calcul par la route impossible (${road.error}). L'estimation reste affichée.`
                  : 'Envoie votre position, arrondie à environ 100 m, à routing.openstreetmap.de, qui garde un journal des demandes.'}
              </p>
            </>
          )}
        </>
      ) : (
        <p class="small muted">Aucun prix pour cette sélection.</p>
      )}
    </div>
  );
}
