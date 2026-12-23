import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import { clipSeries, dayOf, decodeSeries, encodeSeries, priceAt, seriesOf, seriesStats, todayIn, type Point } from '../shared/history';
import { paths } from '../shared/schema';
import { ES_DAYS_PER_NIGHT, addDay, buildEsHistory, esDate, type DayPrices } from '../pipeline/history/es';
import { AnnualParser, parseZipStream } from '../pipeline/history/fr';
import { decodeHistory, emptySeries, encodeHistory, loadHistory, publishHistory, saveHistory, type History } from '../pipeline/history/store';
import { priceTicks } from '../src/popup/PriceHistory';

const D = dayOf('2026-03-10');
const XML = `<?xml version="1.0" encoding="ISO-8859-1"?><pdv_liste>
<pdv id="1000001" latitude="4620100" longitude="519800" cp="01000" pop="R">
  <adresse>1 rue de l'Été</adresse>
  <prix nom="Gazole" id="1" maj="2026-03-10T08:00:00" valeur="1.700"/>
  <prix nom="Gazole" id="1" maj="2026-03-10T18:00:00" valeur="1.720"/>
  <prix nom="Gazole" id="1" maj="2026-03-11T08:00:00" valeur="1.720"/>
  <prix nom="Gazole" id="1" maj="2026-03-15T08:00:00" valeur="1.690"/>
  <prix nom="Gazole" id="1" maj="2026-03-13T08:00:00" valeur="1.750"/>
  <prix nom="E10" id="5" maj="2026-03-12 08:00:00" valeur="1650"/>
  <prix nom="E10" id="5" maj="2026-03-13T08:00:00" valeur="99.9"/>
  <prix/>
</pdv>
<pdv id="2" latitude="1" longitude="1" cp="02000" pop="R"><prix nom="Gazole" id="1" maj="2026-03-10T08:00:00" valeur="1.5"/></pdv>
</pdv_liste>`;
const gazole: Point[] = [[D, 1720], [D + 3, 1750], [D + 5, 1690]];

const parse = (feed: (p: AnnualParser) => void) => {
  const out: History['series'] = new Map();
  feed(new AnnualParser((id) => id === 1000001, out));
  return out;
};

describe('séries (shared/history)', () => {
  it('encodage en écarts, aller-retour', () => {
    expect(encodeSeries(gazole, D - 2)).toEqual([2, 1720, 3, 30, 2, -60]);
    expect(decodeSeries(encodeSeries(gazole, D - 2), D - 2)).toEqual(gazole);
  });
  it('clipSeries reporte le prix en vigueur au début de la période', () => {
    expect(clipSeries(gazole, D + 1, D + 4)).toEqual([[D + 1, 1720], [D + 3, 1750]]);
    expect(clipSeries(gazole, D + 3, D + 9)).toEqual([[D + 3, 1750], [D + 5, 1690]]);
    expect(clipSeries(gazole, D + 20, D + 30)).toEqual([[D + 20, 1690]]);
    expect(clipSeries(gazole, D - 9, D - 1)).toEqual([]);
  });
  it('moyenne pondérée par la durée de chaque prix', () => {
    // 3 jours à 1,720, 2 jours à 1,750, 1 jour à 1,690.
    expect(seriesStats(gazole, D + 5)).toEqual({ min: 1690, max: 1750, avg: (3 * 1720 + 2 * 1750 + 1690) / 6 });
    expect(seriesStats([], D)).toBeNull();
  });
  it('priceAt', () => {
    expect([D - 1, D, D + 2, D + 3, D + 99].map((d) => priceAt(gazole, d))).toEqual([null, 1720, 1720, 1750, 1690]);
  });
  it('todayIn suit le calendrier local', () => {
    expect(todayIn('Europe/Paris', Date.parse('2026-03-10T23:30:00Z'))).toBe(D + 1);
    expect(todayIn('Europe/Paris', Date.parse('2026-03-10T22:30:00Z'))).toBe(D);
  });
});

describe('France : fichier annuel', () => {
  it('dernier prix du jour, répétitions retirées, ordre rétabli, valeurs aberrantes et autres stations ignorées', () => {
    const out = parse((p) => {
      p.push(XML);
      p.end();
    });
    expect([...out.keys()]).toEqual([1000001]);
    expect(out.get(1000001)![0]).toEqual(gazole);
    expect(out.get(1000001)![2]).toEqual([[D + 2, 1650]]);
  });
  it('même résultat quelle que soit la coupe des morceaux', () => {
    const whole = parse((p) => (p.push(XML), p.end()));
    for (const size of [1, 7, 64]) {
      expect(parse((p) => {
        for (let k = 0; k < XML.length; k += size) p.push(XML.slice(k, k + size));
        p.end();
      })).toEqual(whole);
    }
  });
  it('un prix modifié puis rétabli dans la journée ne crée pas de point', () => {
    const line = (maj: string, v: string) => `<prix nom="Gazole" id="1" maj="${maj}" valeur="${v}"/>`;
    const out = parse((p) => {
      p.push(`<pdv id="1000001">${line('2026-03-10T08:00:00', '1.7')}${line('2026-03-12T08:00:00', '1.9')}${line('2026-03-12T09:00:00', '1.7')}</pdv>`);
      p.end();
    });
    expect(out.get(1000001)![0]).toEqual([[D, 1700]]);
  });
  it('zip lu en flux ; archive tronquée refusée', async () => {
    const zip = zipSync({ 'annuel.xml': new Uint8Array(Buffer.from(XML, 'latin1')) });
    const chunks = async function* (end: number) {
      for (let k = 0; k < end; k += 50) yield zip.slice(k, Math.min(k + 50, end));
    };
    const out: History['series'] = new Map();
    await parseZipStream(chunks(zip.length), new AnnualParser((id) => id === 1000001, out));
    expect(out.get(1000001)![0]).toEqual(gazole);
    await expect(parseZipStream(chunks(200), new AnnualParser(() => true, new Map()))).rejects.toThrow();
  });
});

describe('Espagne : un fichier par jour', () => {
  const day = (p: number): DayPrices => new Map([[7, [p, 0, 0, 0, 0, 0]]]);
  it('ajout vers l’avant et vers le passé sans points répétés', () => {
    const h: History = { from: D, to: D - 1, series: new Map() };
    addDay(h, D - 1, day(1500));
    addDay(h, D - 2, day(1500));
    addDay(h, D - 3, day(1400));
    addDay(h, D, day(1500));
    addDay(h, D + 1, day(1600));
    expect(h.series.get(7)![0]).toEqual([[D - 3, 1400], [D - 2, 1500], [D + 1, 1600]]);
    expect([h.from, h.to]).toEqual([D - 3, D + 1]);
    expect(() => addDay(h, D + 9, day(1))).toThrow();
  });
  it('30 jours par nuit, puis reprise : hier d’abord, le passé ensuite', async () => {
    const asked: number[] = [];
    const get = async (d: number) => (asked.push(d), day(1500));
    const first = (await buildEsHistory(null, D, get))!;
    expect([first.from, first.to]).toEqual([D - ES_DAYS_PER_NIGHT, D - 1]);
    asked.length = 0;
    const second = (await buildEsHistory(first, D + 1, get))!;
    expect(asked[0]).toBe(D);
    expect([second.from, second.to]).toEqual([D - 2 * ES_DAYS_PER_NIGHT + 1, D]);
    expect(second.series.get(7)![0]).toEqual([[second.from, 1500]]);
  });
  it('échec au milieu : période d’un seul tenant ; échec d’emblée : rien à écrire', async () => {
    const h = await buildEsHistory(null, D, async (d) => {
      if (d === D - 5) throw new Error('503');
      return day(1500);
    });
    expect([h!.from, h!.to]).toEqual([D - 4, D - 1]);
    expect(await buildEsHistory(null, D, () => Promise.reject(new Error('503')))).toBeNull();
  });
  it('format de date du ministère', () => expect(esDate(dayOf('2026-12-02'))).toBe('02-12-2026'));
});

describe('fichiers publiés', () => {
  const dirs: string[] = [];
  const temp = async () => {
    const d = await mkdtemp(join(tmpdir(), 'histo-'));
    dirs.push(d);
    return d;
  };
  afterEach(async () => {
    for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
  });
  const history = (): History => {
    const s = emptySeries();
    s[0] = gazole;
    return { from: D + 1, to: D + 5, series: new Map([[7, s], [8, s]]) };
  };

  it('écriture par zone, relecture, copie dans le site ; station disparue écartée', async () => {
    const root = await temp();
    const site = await temp();
    const files = encodeHistory('FR', history(), new Map([[7, '81']]));
    expect(files.map((f) => [f.zone, Object.keys(f.items)])).toEqual([['81', ['7']]]);
    await saveHistory(files, 'FR', root);
    const back = (await loadHistory('FR', root))!;
    expect(back.series.get(7)![0]).toEqual([[D + 1, 1720], [D + 3, 1750], [D + 5, 1690]]);
    await publishHistory('FR', site, ['81'], null, root);
    const file = JSON.parse(await readFile(join(site, paths.history('FR', '81')), 'utf8'));
    expect(seriesOf(file, 7, 'gazole')).toEqual(back.series.get(7)![0]);
    expect(seriesOf(file, 7, 'e85')).toEqual([]);
    expect(seriesOf(file, 99, 'gazole')).toEqual([]);
  });
  it('fichiers de nuits différentes refusés ; historique absent : null', async () => {
    const [f] = encodeHistory('FR', history(), new Map([[7, '81']]));
    expect(decodeHistory([f!, { ...f!, to: f!.to + 1 }])).toBeNull();
    expect(await loadHistory('ES', await temp())).toBeNull();
  });
  it('code de zone invalide refusé', () => expect(() => paths.history('FR', '../x')).toThrow());
});

describe('graduations', () => {
  it('rondes, 2 à 5 valeurs, couvrant les prix', () => {
    for (const [a, b] of [[1700, 1700], [1699, 1701], [1523, 2235], [1848, 1860], [700, 3900]] as const) {
      const t = priceTicks(a, b);
      expect(t.length).toBeGreaterThanOrEqual(2);
      expect(t.length).toBeLessThanOrEqual(5);
      expect(t[0]!).toBeLessThanOrEqual(a);
      expect(t[t.length - 1]!).toBeGreaterThanOrEqual(b);
    }
  });
});
