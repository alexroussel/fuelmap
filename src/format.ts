/** Prix en euros, 3 décimales comme à la pompe : "2,199 €". */
export const euro = (v: number) => `${v.toFixed(3).replace('.', ',')} €`;

export const int = (n: number) => n.toLocaleString('fr-FR');

/** "il y a 2 h — 03/11 19:12" */
export function ago(ms: number | string | null, now = Date.now()): string {
  if (ms === null || ms === 0) return 'heure inconnue';
  const t = typeof ms === 'string' ? Date.parse(ms) : ms;
  const min = Math.max(0, Math.round((now - t) / 60000));
  const rel =
    min < 1 ? "à l'instant" : min < 60 ? `il y a ${min} min` : min < 48 * 60 ? `il y a ${Math.round(min / 60)} h` : `il y a ${Math.round(min / 1440)} j`;
  const abs = new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return `${rel} — ${abs}`;
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
