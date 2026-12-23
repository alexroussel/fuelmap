// `npm run history [-- --country fr]` : construit l'historique des prix dans .history (D48), puis le
// copie dans public/. En CI, lancé chaque nuit par history.yml ; update.yml publie le résultat.
import { parseArgs } from 'node:util';
import { todayIn } from '../../shared/history';
import type { CountryCode } from '../../shared/schema';
import { errMsg } from '../lib/http';
import { log } from '../lib/log';
import { Previous } from '../lib/previous';
import { buildEsHistory } from './es';
import { buildFrHistory } from './fr';
import { encodeHistory, loadHistory, publishHistory, restoreFromSite, saveHistory, zoneMap } from './store';

const { values } = parseArgs({ options: { out: { type: 'string', default: 'public' }, country: { type: 'string', default: 'all' } } });
const countries: CountryCode[] = values.country === 'all' ? ['FR', 'ES'] : [values.country.toUpperCase() as CountryCode];
const siteUrl = process.env.SITE_URL ? process.env.SITE_URL.replace(/\/?$/, '/') : null;
const previous = new Previous(values.out, siteUrl);

let updated = 0;
for (const c of countries) {
  try {
    const file = await previous.stations(c);
    if (!file) throw new Error('liste des stations introuvable (lancez d’abord `npm run data`)');
    const zones = zoneMap(file);
    let h;
    if (c === 'FR') h = await buildFrHistory(zones, todayIn('Europe/Paris'));
    else {
      let prev = await loadHistory('ES');
      if (!prev && (await restoreFromSite('ES', file.zones, siteUrl))) prev = await loadHistory('ES');
      h = await buildEsHistory(prev, todayIn('Europe/Madrid'));
    }
    if (h) {
      const files = encodeHistory(c, h, zones);
      const bytes = await saveHistory(files, c);
      log.info(`${c} : historique écrit, ${files.length} fichiers, ${(bytes / 1e6).toFixed(1)} Mo`);
      updated++;
    }
    await publishHistory(c, values.out, file.zones, null);
  } catch (e) {
    // L'historique précédent reste en place et continue d'être publié.
    log.error(`${c} : historique non mis à jour : ${errMsg(e)}`);
  }
}
process.exit(updated ? 0 : 1);
