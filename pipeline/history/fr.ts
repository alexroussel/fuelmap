import { Unzip, UnzipInflate } from 'fflate';
import { fuelFromFrName, isPlausiblePrice, TILE_FUELS } from '../../shared/fuels';
import { DAY_MS, dayOf, type Point } from '../../shared/history';
import { HISTORY_DAYS } from '../../shared/schema';
import { errMsg, fetchRetry } from '../lib/http';
import { log } from '../lib/log';
import { emptySeries, type History } from './store';

export const FR_YEAR_URL = 'https://donnees.roulez-eco.fr/opendata/annee/';

/**
 * Lit au fil de l'eau un fichier annuel (≈ 400 Mo décompressés, trop pour une seule chaîne) :
 * `push` reçoit des morceaux de XML coupés n'importe où, `end` clôt la dernière station.
 * Les prix sont ajoutés à `out` sous forme de points de changement par jour.
 */
export class AnnualParser {
  private rest = '';
  private id = 0;
  /** Prix de la station en cours : par carburant, [maj, prix en millièmes]. */
  private current: [string, number][][] = TILE_FUELS.map(() => []);
  records = 0;

  constructor(
    private readonly keep: (id: number) => boolean,
    private readonly out: Map<number, Point[][]>,
  ) {}

  push(chunk: string): void {
    const text = this.rest + chunk;
    const cut = text.lastIndexOf('>') + 1;
    this.rest = text.slice(cut);
    const re = /<pdv\s[^>]*?\bid="(\d+)"|<prix\s([^>]*)>/g;
    const body = text.slice(0, cut);
    for (let m = re.exec(body); m; m = re.exec(body)) {
      if (m[1]) {
        this.flush();
        this.id = Number(m[1]);
      } else if (this.keep(this.id)) this.price(m[2]!);
    }
  }

  end(): void {
    this.flush();
    this.id = 0;
  }

  private price(a: string): void {
    const nom = /\bnom="([^"]*)"/.exec(a)?.[1];
    const maj = /\bmaj="([^"]*)"/.exec(a)?.[1];
    const val = Number(/\bvaleur="([^"]*)"/.exec(a)?.[1]);
    const f = nom ? fuelFromFrName(nom) : null;
    if (!f || !maj) return;
    // Anciens fichiers en millièmes ("1639"), récents en euros ("1.639"), comme parsePdvXml.
    const price = val > 100 ? val / 1000 : val;
    if (!isPlausiblePrice(price)) return;
    this.records++;
    this.current[TILE_FUELS.indexOf(f)]!.push([maj.replace(' ', 'T'), Math.round(price * 1000)]);
  }

  private flush(): void {
    this.current.forEach((list, fi) => {
      if (!list.length) return;
      this.current[fi] = [];
      // Même format de date partout : l'ordre alphabétique est l'ordre chronologique (tri stable).
      list.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
      let series = this.out.get(this.id);
      if (!series) this.out.set(this.id, (series = emptySeries()));
      const pts = series[fi]!;
      for (const [maj, p] of list) {
        const d = dayOf(maj);
        if (Number.isNaN(d)) continue;
        const last = pts[pts.length - 1];
        if (last && last[0] === d) {
          last[1] = p; // le dernier prix du jour compte
          if (pts.length > 1 && pts[pts.length - 2]![1] === p) pts.pop();
        } else if (!last || last[1] !== p) pts.push([d, p]);
      }
    });
  }
}

/** Décompresse un zip en flux et passe le XML (ISO-8859-1) au parseur. */
export async function parseZipStream(chunks: AsyncIterable<Uint8Array>, parser: AnnualParser): Promise<void> {
  const decoder = new TextDecoder('latin1');
  let done = false;
  let error: Error | null = null;
  const unzip = new Unzip((file) => {
    if (!file.name.toLowerCase().endsWith('.xml')) return;
    file.ondata = (err, data, final) => {
      if (err) error = err;
      else parser.push(decoder.decode(data));
      if (final) done = true;
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  for await (const c of chunks) {
    unzip.push(c);
    if (error) throw error;
  }
  unzip.push(new Uint8Array(0), true);
  if (error) throw error;
  if (!done) throw new Error('archive incomplète ou sans XML');
  parser.end();
}

/**
 * Historique France : reconstruit chaque nuit depuis les fichiers annuels officiels (l'année en
 * cours est régénérée vers 23:45 UTC), donc sans état à conserver ni trou possible.
 */
export async function buildFrHistory(stations: Map<number, string>, today: number): Promise<History> {
  const from = today - HISTORY_DAYS;
  const to = today - 1;
  const year = (d: number) => new Date(d * DAY_MS).getUTCFullYear();
  const series: History['series'] = new Map();
  for (let y = year(from); y <= year(to); y++) {
    const t0 = Date.now();
    const parser = new AnnualParser((id) => stations.has(id), series);
    try {
      const res = await fetchRetry(`${FR_YEAR_URL}${y}`, { label: `FR annuel ${y}`, timeoutMs: 300_000 });
      await parseZipStream(res.body as unknown as AsyncIterable<Uint8Array>, parser);
    } catch (e) {
      // Début janvier, le fichier de la nouvelle année peut ne pas exister encore.
      if (y === year(to) && y > year(from) && to - dayOf(`${y}-01-01`) < 15) {
        log.warn(`FR annuel ${y} indisponible (${errMsg(e)}), ignoré en début d'année`);
        continue;
      }
      throw e;
    }
    log.info(`FR annuel ${y} : ${parser.records} prix lus en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
  const covered = [...series.values()].filter((s) => s.some((p) => p.length)).length;
  if (covered < stations.size * 0.8) throw new Error(`historique trop incomplet : ${covered} stations sur ${stations.size}`);
  return { from, to, series };
}
