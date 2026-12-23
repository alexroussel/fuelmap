import { useState } from 'preact/hooks';
import type { CountryCode } from '../../shared/schema';
import { NO_FILTERS, SERVICE_FILTERS, activeCount, hasServices, type Filters } from '../advanced';
import { int } from '../format';

interface Props {
  country: CountryCode;
  value: Filters;
  onChange: (f: Filters) => void;
  /** Stations masquées par « Ouvert maintenant » faute d'horaires. */
  unknown: number;
}

/** Filtres avancés (D53), sous forme de pastilles : les principaux sur une ligne, les autres dépliables. */
export function AdvancedFilters({ country, value: f, onChange, unknown }: Props) {
  const [more, setMore] = useState(false);
  // Repliés, les filtres actifs restent signalés par leur nombre sur le bouton.
  const hidden = activeCount({ ...f, open: false, h24: false }, country);
  const chip = (key: string, label: string, on: boolean, next: Filters) => (
    <button type="button" key={key} class={`chip ${on ? 'active' : ''}`} aria-pressed={on} onClick={() => onChange(next)}>
      {label}
    </button>
  );
  const road = (r: Filters['road']): Filters => ({ ...f, road: f.road === r ? 'all' : r });

  return (
    <section aria-label="Filtres">
      <div class="head-row filters-head">
        <h2>Filtres</h2>
        {activeCount(f, country) > 0 && (
          <button type="button" class="link small" onClick={() => onChange(NO_FILTERS)}>
            Effacer
          </button>
        )}
      </div>
      <div class="chips">
        {chip('open', 'Ouvert maintenant', f.open, { ...f, open: !f.open })}
        {chip('h24', '24 h/24', f.h24, { ...f, h24: !f.h24 })}
        {hasServices(country) && (
          <button
            type="button"
            class={`chip more-chip ${!more && hidden ? 'active' : ''}`}
            aria-expanded={more}
            aria-controls="more-filters"
            aria-label={`${more ? 'Moins' : 'Plus'} de filtres${!more && hidden ? `, ${hidden} actif${hidden > 1 ? 's' : ''}` : ''}`}
            onClick={() => setMore(!more)}
          >
            {more ? 'Moins ▴' : `Plus${hidden ? ` (${hidden})` : ''} ▾`}
          </button>
        )}
      </div>
      <div class="chips" id="more-filters" hidden={!more || !hasServices(country)}>
        {hasServices(country) && chip('other', 'Hors autoroute', f.road === 'other', road('other'))}
        {hasServices(country) && chip('highway', 'Autoroute', f.road === 'highway', road('highway'))}
        {hasServices(country) &&
          SERVICE_FILTERS.map((s) => {
            const on = f.services.includes(s.id);
            return chip(s.id, s.label, on, { ...f, services: on ? f.services.filter((x) => x !== s.id) : [...f.services, s.id] });
          })}
      </div>
      {f.open && (
        <p class="small muted">
          {country === 'FR' ? 'Automates 24/24 compris. ' : ''}
          {unknown > 0 ? `${int(unknown)} station(s) sans horaires connus masquée(s).` : 'Selon les horaires déclarés.'}
        </p>
      )}
      {!hasServices(country) && <p class="small muted">Services et autoroutes : non communiqués par l'Espagne.</p>}
    </section>
  );
}
