// `npm run data [-- --country fr --fast --out public]` : génère public/data/…
// En CI, SITE_URL pointe vers le site publié pour reprendre la dernière version valide (D8).
import { parseArgs } from 'node:util';
import type { CountryCode } from '../shared/schema';
import { run } from './run';

const { values } = parseArgs({
  options: {
    out: { type: 'string', default: 'public' },
    country: { type: 'string', default: 'all' },
    fast: { type: 'boolean', default: false },
  },
});

const countries: CountryCode[] = values.country === 'all' ? ['FR', 'ES'] : [values.country.toUpperCase() as CountryCode];
const ok = await run({ outDir: values.out, countries, fast: values.fast, siteUrl: process.env.SITE_URL ?? null });
process.exit(ok ? 0 : 1);
