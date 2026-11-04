import { useMemo, useRef, useState } from 'preact/hooks';
import { searchZones, type ZoneSuggestion } from '../filter';
import { int } from '../format';

type Candidate = ZoneSuggestion & { key: string };

interface Props {
  candidates: Candidate[];
  /** Zone actuellement choisie (affichée dans le champ). */
  selected: Candidate | null;
  placeholder: string;
  onSelect: (code: string | null) => void;
}

/** Champ de saisie avec autocomplétion (clavier : ↑ ↓ Entrée Échap) et bouton d'effacement. */
export function ZoneSearch({ candidates, selected, placeholder, onSelect }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const shown = open ? query : selected ? selected.label : query;
  const results = useMemo(() => searchZones(candidates, query), [candidates, query]);

  const choose = (c: Candidate) => {
    onSelect(c.code);
    setQuery('');
    setOpen(false);
    input.current?.blur();
  };
  const clear = () => {
    onSelect(null);
    setQuery('');
    setOpen(true);
    input.current?.focus();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, results.length - 1));
    else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
    else if (e.key === 'Enter' && results[active]) choose(results[active]);
    else if (e.key === 'Escape') {
      setOpen(false);
      input.current?.blur();
    } else return;
    e.preventDefault();
  };

  return (
    <div class="zone-search">
      <div class="input-wrap">
        <input
          ref={input}
          type="search"
          inputMode="search"
          autoComplete="off"
          spellcheck={false}
          placeholder={placeholder}
          value={shown}
          aria-autocomplete="list"
          aria-expanded={open && results.length > 0}
          aria-controls="zone-results"
          onFocus={() => {
            setOpen(true);
            setQuery('');
          }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onInput={(e) => {
            setQuery((e.target as HTMLInputElement).value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={onKey}
        />
        {(selected || query) && (
          <button type="button" class="clear" aria-label="Effacer" onMouseDown={(e) => e.preventDefault()} onClick={clear}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
            </svg>
          </button>
        )}
      </div>
      {open && results.length > 0 && (
        <ul class="suggestions" id="zone-results" role="listbox">
          {results.map((r, k) => (
            <li
              key={r.code}
              role="option"
              aria-selected={k === active}
              class={k === active ? 'active' : ''}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(r);
              }}
              onMouseEnter={() => setActive(k)}
            >
              <span>{r.label}</span>
              <span class="hint">
                {r.hint && <b>{r.hint}</b>} {int(r.stations)} st.
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
