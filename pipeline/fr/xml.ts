import { unzipSync } from 'fflate';
import { fuelFromFrName, isPlausiblePrice, type FuelCode } from '../../shared/fuels';
import { zonedLocalToEpoch } from '../../shared/time';
import { fetchBytes } from '../lib/http';
import type { RawStation, Rupture, SourceResult } from '../model';
import { interpretDays, type RawDay } from './hours';

export const XML_INSTANT_URL = 'https://donnees.roulez-eco.fr/opendata/instantane';
export const XML_DAILY_URL = 'https://donnees.roulez-eco.fr/opendata/jour';

const ATTR_RE = /([\w-]+)="([^"]*)"/g;
function attrs(s: string): Record<string, string> {
  const o: Record<string, string> = {};
  for (const m of s.matchAll(ATTR_RE)) o[m[1]!] = decodeEntities(m[2]!);
  return o;
}

function decodeEntities(s: string): string {
  return s.includes('&')
    ? s
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(+n))
        .replace(/&amp;/g, '&')
    : s;
}

const text = (body: string, tag: string): string => {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(body);
  return m ? decodeEntities(m[1]!.trim()) : '';
};

/**
 * Parse un fichier XML roulez-eco (instantané ou quotidien), déjà décodé en chaîne.
 * Format : un `<pdv>` par station, attributs `id latitude longitude cp pop` (coordonnées ×100 000),
 * `<prix nom maj valeur>`, `<rupture nom debut fin type>` (quotidien uniquement), `<horaires>`.
 * Les heures `maj` sont locales (Paris), au format "AAAA-MM-JJ HH:MM:SS" ou "AAAA-MM-JJTHH:MM:SS".
 */
export function parsePdvXml(xml: string): RawStation[] {
  const out: RawStation[] = [];
  for (const m of xml.matchAll(/<pdv\s([^>]*)>([\s\S]*?)<\/pdv>/g)) {
    const a = attrs(m[1]!);
    const body = m[2]!;
    const id = Number(a.id);
    const lat = Number(a.latitude) / 1e5;
    const lon = Number(a.longitude) / 1e5;
    if (!id || !Number.isFinite(lat) || !Number.isFinite(lon) || lat === 0) continue;

    const prices: RawStation['prices'] = {};
    for (const p of body.matchAll(/<prix\s([^>]*)\/?>/g)) {
      const pa = attrs(p[1]!);
      const f = fuelFromFrName(pa.nom ?? '');
      const v = Number(pa.valeur);
      // Les anciens fichiers donnent la valeur en millièmes ("1639"), les récents en euros ("1.639").
      const price = v > 100 ? v / 1000 : v;
      if (f && isPlausiblePrice(price)) prices[f] = { price, at: zonedLocalToEpoch(pa.maj) };
    }

    const ruptures: RawStation['ruptures'] = {};
    for (const r of body.matchAll(/<rupture\s([^>]*)\/?>/g)) {
      const ra = attrs(r[1]!);
      const f = fuelFromFrName(ra.nom ?? '');
      // Une rupture avec date de fin est terminée.
      if (!f || ra.fin) continue;
      const type: Rupture['type'] = ra.type === 'definitive' ? 'definitive' : 'temporaire';
      ruptures[f] = { type, since: zonedLocalToEpoch(ra.debut) };
    }

    let hours: RawStation['hours'] = null;
    let automate24 = false;
    const hm = /<horaires\s*([^>]*)>([\s\S]*?)<\/horaires>/.exec(body);
    if (hm) {
      automate24 = attrs(hm[1]!)['automate-24-24'] === '1';
      const days: RawDay[] = [];
      for (const j of hm[2]!.matchAll(/<jour\s([^>]*?)(?:\/>|>([\s\S]*?)<\/jour>)/g)) {
        const ja = attrs(j[1]!);
        const slots = [...(j[2] ?? '').matchAll(/<horaire\s([^>]*)\/?>/g)].map((h) => {
          const ha = attrs(h[1]!);
          return [ha.ouverture ?? '', ha.fermeture ?? ''] as [string, string];
        });
        days.push({ id: Number(ja.id), closed: ja.ferme === '1', slots });
      }
      hours = interpretDays(days);
    }

    const services = [...body.matchAll(/<service>([\s\S]*?)<\/service>/g)].map((s) => decodeEntities(s[1]!.trim()));

    out.push({
      id,
      lat,
      lon,
      addr: text(body, 'adresse'),
      cp: a.cp ?? '',
      city: text(body, 'ville'),
      highway: a.pop === 'A',
      automate24,
      depCode: null,
      regionCode: null,
      prices,
      ruptures,
      hours,
      services,
    });
  }
  return out;
}

/** Télécharge un zip roulez-eco et renvoie le XML qu'il contient, décodé (ISO-8859-1). */
async function fetchZippedXml(url: string, label: string): Promise<{ xml: string; lastModified: number | null }> {
  const { bytes, res } = await fetchBytes(url, { label, timeoutMs: 120_000 });
  const files = unzipSync(bytes, { filter: (f) => f.name.toLowerCase().endsWith('.xml') });
  const first = Object.values(files)[0];
  if (!first) throw new Error(`${label} : aucun XML dans l'archive`);
  const lm = Date.parse(res.headers.get('last-modified') ?? '');
  return { xml: new TextDecoder('latin1').decode(first), lastModified: Number.isFinite(lm) ? lm : null };
}

/**
 * Source de secours : XML instantané (sans ruptures depuis 2026, cf. SOURCES §1.2),
 * complété par les ruptures du flux quotidien de la veille si celui-ci est disponible.
 */
export async function fetchXmlFallback(): Promise<SourceResult> {
  const warnings: string[] = [];
  const inst = await fetchZippedXml(XML_INSTANT_URL, 'FR XML instantané (roulez-eco)');
  const stations = parsePdvXml(inst.xml);

  const hasRuptures = stations.some((s) => Object.keys(s.ruptures).length > 0);
  if (!hasRuptures) {
    try {
      const daily = await fetchZippedXml(XML_DAILY_URL, 'FR XML quotidien (ruptures)');
      const byId = new Map(parsePdvXml(daily.xml).map((s) => [s.id, s.ruptures]));
      for (const s of stations) {
        const r = byId.get(s.id);
        if (!r) continue;
        for (const [f, rupt] of Object.entries(r) as [FuelCode, Rupture][]) {
          // Une rupture de la veille n'a plus de sens si un prix a été saisi depuis.
          const p = s.prices[f];
          if (!p || (rupt.since !== null && p.at !== null && p.at < rupt.since)) {
            if (p) delete s.prices[f];
            s.ruptures[f] = rupt;
          }
        }
      }
      warnings.push('ruptures issues du flux quotidien de la veille (XML instantané sans ruptures)');
    } catch (e) {
      warnings.push(`ruptures indisponibles (${e instanceof Error ? e.message : e})`);
    }
  }
  return { stations, source: 'roulez-eco-xml', sourceAt: inst.lastModified, warnings };
}
