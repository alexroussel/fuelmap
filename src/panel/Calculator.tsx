import { useState } from 'preact/hooks';
import { fillGain, fillLabel, fillResult, fillValue, MAX_FILL, parseAmount, type Fill } from '../fill';
import type { PriceStats } from '../filter';

interface Props {
  fill: Fill;
  onChange: (f: Fill) => void;
  stats: PriceStats | null;
  /** Zone de la moyenne ("France", "Tarn"…). */
  zone: string;
  fuel: string;
}

/** Calculateur de plein (D52) : saisie, et résultat au prix le plus bas et au prix moyen de la zone. */
export function Calculator({ fill, onChange, stats, zone, fuel }: Props) {
  const value = fill[fill.by];
  // Texte en cours de frappe ; une saisie invalide ne change pas le dernier calcul valide.
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? String(value).replace('.', ',');
  const invalid = parseAmount(text) === null;
  const setBy = (by: Fill['by']) => {
    setDraft(null);
    onChange({ ...fill, by });
  };

  return (
    <section class="calc" aria-label="Calculateur de plein">
      <h2>Mon plein</h2>
      <div class="calc-row">
        <div class="input-wrap">
          <input
            type="text"
            inputMode="decimal"
            autocomplete="off"
            aria-label={fill.by === 'liters' ? 'Volume en litres' : 'Montant en euros'}
            aria-invalid={invalid}
            value={text}
            onFocus={(e) => e.currentTarget.select()}
            onInput={(e) => {
              const s = e.currentTarget.value;
              setDraft(s);
              const n = parseAmount(s);
              if (n !== null) onChange({ ...fill, [fill.by]: n });
            }}
            onBlur={() => setDraft(null)}
          />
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
    </section>
  );
}
