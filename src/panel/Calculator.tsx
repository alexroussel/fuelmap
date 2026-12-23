import type { ComponentChildren } from 'preact';
import { fillGain, fillLabel, fillResult, fillValue, MAX_FILL, type Fill } from '../fill';
import type { PriceStats } from '../filter';
import { useAmount } from './useAmount';

interface Props {
  fill: Fill;
  onChange: (f: Fill) => void;
  stats: PriceStats | null;
  /** Zone de la moyenne ("France", "Tarn"…). */
  zone: string;
  fuel: string;
  /** Rentabilité du détour (D55), sous le résultat. */
  children?: ComponentChildren;
}

/** Calculateur de plein (D52) : saisie, et résultat au prix le plus bas et au prix moyen de la zone. */
export function Calculator({ fill, onChange, stats, zone, fuel, children }: Props) {
  const { invalid, reset, props } = useAmount(fill[fill.by], (n) => onChange({ ...fill, [fill.by]: n }), MAX_FILL);
  const setBy = (by: Fill['by']) => {
    reset();
    onChange({ ...fill, by });
  };

  return (
    <section class="calc" aria-label="Calculateur de plein">
      <h2>Mon plein</h2>
      <div class="calc-row">
        <div class="input-wrap">
          <input {...props} aria-label={fill.by === 'liters' ? 'Volume en litres' : 'Montant en euros'} />
        </div>
        <div class="sort" role="group" aria-label="Unité">
          <button type="button" class={fill.by === 'liters' ? 'active' : ''} aria-pressed={fill.by === 'liters'} onClick={() => setBy('liters')}>
            Litres
          </button>
          <button type="button" class={fill.by === 'euros' ? 'active' : ''} aria-pressed={fill.by === 'euros'} onClick={() => setBy('euros')}>
            Euros
          </button>
        </div>
      </div>
      {invalid ? (
        <p class="small warn">Entrez un nombre entre 0 et {MAX_FILL}.</p>
      ) : stats ? (
        <>
          <dl class="calc-result">
            <div>
              <dt>Au moins cher</dt>
              <dd>{fillValue(fill, fillResult(fill, stats.min))}</dd>
            </div>
            <div>
              <dt>Au prix moyen</dt>
              <dd>{fillValue(fill, fillResult(fill, stats.avg))}</dd>
            </div>
            <div class="gain">
              <dt>{fill.by === 'liters' ? 'Économie' : 'En plus'}</dt>
              <dd>{fillValue(fill, fillGain(fill, stats.min, stats.avg))}</dd>
            </div>
          </dl>
          <p class="small muted">
            {fillLabel(fill)} de {fuel} · {zone}
          </p>
        </>
      ) : (
        <p class="small muted">Aucun prix pour cette sélection.</p>
      )}
      {children}
    </section>
  );
}
