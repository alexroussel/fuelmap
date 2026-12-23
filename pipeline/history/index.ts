// `npm run history [-- --country fr]` : construit l'historique des prix dans .history (D48), puis le
// copie dans public/. `npm run history:es` (sur un PC) l'envoie aussi à GitHub (D51) ; `-- --days 365` pour tout rattraper. En CI, lancé chaque nuit par history.yml ; update.yml publie le résultat.
import { parseArgs } from 'node:util';
import { todayIn } from '../../shared/history';
import type { CountryCode } from '../../shared/schema';
import { errMsg } from '../lib/http';
import { log } from '../lib/log';
import { Previous } from '../lib/previous';
import { bestOf, readBundle, uploadBundle, writeBundle } from './bundle';
import { ES_DAYS_PER_NIGHT, buildEsHistory } from './es';
import { buildFrHistory } from './fr';
import { encodeHistory, loadHistory, publishHistory, restoreFromSite, saveHistory, zoneMap } from './store';

const { values } = parseArgs({ options: { out: { type: 'string', default: 'public' }, country: { type: 'string', default: 'all' }, days: { type: 'string' }, upload: { type: 'boolean', default: false } } });
const days = Number(values.days ?? ES_DAYS_PER_NIGHT);
if (!Number.isInteger(days) || days < 1) throw new Error('--days : nombre de jours entier attendu');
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
      // Historique envoyé depuis un PC, s'il est plus complet (D51). Gardé même si le ministère ne répond pas.
      const best = bestOf(prev, await readBundle());
      if (best && best !== prev) {
        await saveHistory(encodeHistory('ES', best, zones), 'ES');
        log.info('ES : historique envoyé depuis un PC repris');
        updated++;
      }
      h = await buildEsHistory(best, todayIn('Europe/Madrid'), undefined, days);
      if (!h && values.upload) h = best; // déjà à jour : à envoyer quand même
    }
    if (h) {
      const files = encodeHistory(c, h, zones);
      const bytes = await saveHistory(files, c);
      log.info(`${c} : historique écrit, ${files.length} fichiers, ${(bytes / 1e6).toFixed(1)} Mo`);
      updated++;
      if (c === 'ES' && values.upload) uploadBundle(await writeBundle(files));
    }
    await publishHistory(c, values.out, file.zones, null);
  } catch (e) {
    // L'historique précédent reste en place et continue d'être publié.
    log.error(`${c} : historique non mis à jour : ${errMsg(e)}`);
  }
}
process.exit(updated ? 0 : 1);
