const t0 = Date.now();
const stamp = () => `[${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s]`;

// Les préfixes ::warning:: / ::error:: s'affichent comme annotations dans l'interface GitHub Actions.
const inCI = !!process.env.GITHUB_ACTIONS;

export const log = {
  info: (...a: unknown[]) => console.log(stamp(), ...a),
  warn: (msg: string) => console.warn(inCI ? `::warning::${msg}` : `${stamp()} ⚠ ${msg}`),
  error: (msg: string) => console.error(inCI ? `::error::${msg}` : `${stamp()} ✖ ${msg}`),
};
