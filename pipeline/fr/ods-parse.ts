// Parseur du flux JSON ODS, sans dépendance Node : utilisé par le pipeline ET par le navigateur
// (bouton « Rafraîchir en direct », l'API ODS autorisant les requêtes cross-origin).
import { TILE_FUELS, fuelFromFrName, isPlausiblePrice, type FuelCode } from '../../shared/fuels';
import { zonedLocalToEpoch } from '../../shared/time';
import type { RawStation } from '../model';
import { parseOdsHours } from './hours';

export const ODS_DATASET =
  'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2';

/** Enregistrement de l'export JSON (seuls les champs utilisés ; cf. docs/SOURCES.md §1.1). */
export interface OdsRecord {
  id: number;
  geom?: { lon: number; lat: number } | null;
  latitude?: string | null;
  longitude?: string | null;
  cp?: string | null;
  pop?: string | null;
  adresse?: string | null;
  ville?: string | null;
  horaires?: string | null;
  horaires_automate_24_24?: string | null;
  services_service?: string[] | null;
  code_departement?: string | null;
  code_region?: string | null;
  carburants_rupture_temporaire?: string | null;
  carburants_rupture_definitive?: string | null;
  [key: string]: unknown;
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** Coordonnées : `geom` décimal, sinon les champs texte ×100 000 (format PTV des flux XML). */
function coords(r: OdsRecord): [number, number] | null {
  if (r.geom && Number.isFinite(r.geom.lat) && Number.isFinite(r.geom.lon)) return [r.geom.lat, r.geom.lon];
  const lat = Number(r.latitude) / 1e5;
  const lon = Number(r.longitude) / 1e5;
  return Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0 ? [lat, lon] : null;
}

export function parseOdsRecords(records: OdsRecord[]): { stations: RawStation[]; warnings: string[] } {
  const stations: RawStation[] = [];
  const warnings: string[] = [];
  let noCoords = 0;
  let badPrices = 0;

  for (const r of records) {
    const c = coords(r);
    if (!c || !r.id) {
      noCoords++;
      continue;
    }
    const prices: RawStation['prices'] = {};
    const ruptures: RawStation['ruptures'] = {};
    for (const f of TILE_FUELS) {
      const p = r[`${f}_prix`];
      if (typeof p === 'number') {
        if (isPlausiblePrice(p)) {
          // `_maj` est en heure de Paris malgré son suffixe "+00:00" (DECISIONS.md D5).
          prices[f] = { price: p, at: zonedLocalToEpoch(str(r[`${f}_maj`])) };
        } else badPrices++;
      }
      const t = str(r[`${f}_rupture_type`]);
      if (t === 'temporaire' || t === 'definitive') {
        ruptures[f] = { type: t, since: zonedLocalToEpoch(str(r[`${f}_rupture_debut`])) };
      }
    }
    // Filet de sécurité : certaines ruptures n'apparaissent que dans les listes agrégées.
    for (const [field, type] of [
      ['carburants_rupture_temporaire', 'temporaire'],
      ['carburants_rupture_definitive', 'definitive'],
    ] as const) {
      for (const name of str(r[field]).split(';')) {
        const f: FuelCode | null = name ? fuelFromFrName(name) : null;
        if (f && !ruptures[f]) ruptures[f] = { type, since: null };
      }
    }

    stations.push({
      id: r.id,
      lat: c[0],
      lon: c[1],
      addr: str(r.adresse),
      cp: str(r.cp),
      city: str(r.ville),
      highway: r.pop === 'A',
      automate24: r.horaires_automate_24_24 === 'Oui',
      depCode: str(r.code_departement) || null,
      regionCode: str(r.code_region) || null,
      prices,
      ruptures,
      hours: parseOdsHours(r.horaires),
      services: Array.isArray(r.services_service) ? r.services_service.map(str).filter(Boolean) : [],
    });
  }
  if (noCoords) warnings.push(`${noCoords} enregistrement(s) sans id ou coordonnées ignoré(s)`);
  if (badPrices) warnings.push(`${badPrices} prix hors plage plausible ignoré(s)`);
  return { stations, warnings };
}
