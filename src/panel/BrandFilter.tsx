import { useState } from 'preact/hooks';
import { BRAND_BY_ID, FAMILIES, OTHER_BRAND } from '../../shared/brands';
import { int } from '../format';

interface Props {
  /** Marques présentes dans les données du pays. */
  available: string[];
  /** Nombre de stations par marque dans la zone choisie. */
  counts: Map<string, number>;
  value: string[] | 'all';
  /** Sélection par défaut du pays (retour quand on décoche « Toutes les marques »). */
  defaults: string[] | 'all';
  onChange: (v: string[] | 'all') => void;
}

/**
 * Filtre marques par familles. Une famille à plusieurs enseignes (TotalEnergies, Intermarché…)
 * se coche en bloc ou se déplie pour choisir ses sous-marques (AS 24 désactivable seul, D19).
 */
export function BrandFilter({ available, counts, value, defaults, onChange }: Props) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const all = value === 'all';
  const selected = new Set(all ? available : value);
  const avail = new Set(available);

  const families = FAMILIES.map((f) => ({ ...f, brands: f.brands.filter((b) => avail.has(b)) }))
    .filter((f) => f.brands.length)
    .map((f) => ({ ...f, count: f.brands.reduce((s, b) => s + (counts.get(b) ?? 0), 0) }))
    // TotalEnergies en tête (sélection par défaut), « Autres » en dernier, le reste par nombre de stations.
    .sort((a, b) => rank(a.id) - rank(b.id) || b.count - a.count);

  const set = (brands: Iterable<string>) => {
    const next = available.filter((b) => new Set(brands).has(b));
    onChange(next.length === available.length ? 'all' : next);
  };
  const toggle = (brands: string[], on: boolean) => {
    const next = new Set(selected);
    for (const b of brands) on ? next.add(b) : next.delete(b);
    set(next);
  };

  return (
    <div class="brands">
      <label class="brand-row all">
        {/* Décocher « Toutes » revient à la sélection par défaut du pays (France : TotalEnergies) ;
            si ce défaut est « toutes » (Espagne), on part d'une sélection vide à cocher. */}
        <input type="checkbox" checked={all} onChange={() => onChange(all ? (defaults === 'all' ? [] : defaults.filter((b) => avail.has(b))) : 'all')} />
        <span>Toutes les marques</span>
      </label>
      <ul>
        {families.map((f) => {
          const n = f.brands.filter((b) => selected.has(b)).length;
          const multi = f.brands.length > 1;
          const expanded = open.has(f.id);
          return (
            <li key={f.id}>
              <div class="brand-row">
                <label>
                  <input
                    type="checkbox"
                    checked={n === f.brands.length}
                    ref={(el) => {
                      if (el) el.indeterminate = n > 0 && n < f.brands.length;
                    }}
                    onChange={() => toggle(f.brands, n < f.brands.length)}
                  />
                  <span>{f.label}</span>
                </label>
                <span class="count">{int(f.count)}</span>
                {multi && (
                  <button
                    type="button"
                    class={`expand ${expanded ? 'open' : ''}`}
                    aria-expanded={expanded}
                    aria-label={`Enseignes ${f.label}`}
                    onClick={() => {
                      const s = new Set(open);
                      expanded ? s.delete(f.id) : s.add(f.id);
                      setOpen(s);
                    }}
                  >
                    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                      <path d="M8 10l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" />
                    </svg>
                  </button>
                )}
              </div>
              {multi && expanded && (
                <ul class="sub">
                  {f.brands.map((b) => (
                    <li key={b} class="brand-row">
                      <label>
                        <input type="checkbox" checked={selected.has(b)} onChange={() => toggle([b], !selected.has(b))} />
                        <span>{BRAND_BY_ID.get(b)?.label ?? b}</span>
                      </label>
                      <span class="count">{int(counts.get(b) ?? 0)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const rank = (family: string) => (family === 'totalenergies' ? 0 : family === OTHER_BRAND ? 2 : 1);
