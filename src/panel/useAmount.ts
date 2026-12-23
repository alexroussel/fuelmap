import { useState } from 'preact/hooks';
import { parseAmount } from '../fill';

/**
 * Champ numérique : garde le texte en cours de frappe ; une saisie invalide ne change pas la
 * dernière valeur valide. `props` se pose sur un <input>.
 */
export function useAmount(value: number, onValue: (n: number) => void, max: number) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? String(value).replace('.', ',');
  const invalid = parseAmount(text, max) === null;
  return {
    invalid,
    reset: () => setDraft(null),
    props: {
      type: 'text' as const,
      inputMode: 'decimal' as const,
      autocomplete: 'off',
      'aria-invalid': invalid,
      value: text,
      onFocus: (e: { currentTarget: HTMLInputElement }) => e.currentTarget.select(),
      onInput: (e: { currentTarget: HTMLInputElement }) => {
        const s = e.currentTarget.value;
        setDraft(s);
        const n = parseAmount(s, max);
        if (n !== null) onValue(n);
      },
      onBlur: () => setDraft(null),
    },
  };
}
