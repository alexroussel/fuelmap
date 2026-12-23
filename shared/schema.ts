import type { FuelCode } from './fuels';

/** Version du format des fichiers publiés. À incrémenter à chaque changement incompatible. */
export const SCHEMA_VERSION = 1;

export type CountryCode = 'FR' | 'ES';

/**
 * Code de zone utilisable dans un nom de fichier : département FR ("01", "2A", "974") ou
 * province ES ("01"–"52"). Ces codes viennent des flux externes : tout autre valeur (ex. "../x")
 * est refusée pour qu'aucun chemin ne sorte du dossier de données.
 */
export const isSafeZone = (zone: string): boolean => /^(\d{2,3}|2[AB])$/.test(zone);

/** Arborescence publiée (relative à la racine du site). */
export const paths = {
  meta: 'data/meta.json',
  stations: (c: CountryCode) => `data/${c.toLowerCase()}/stations.json`,
  zones: (c: CountryCode) => `data/${c.toLowerCase()}/zones.json`,
  details: (c: CountryCode, zone: string) => {
    if (!isSafeZone(zone)) throw new Error(`code de zone invalide : ${JSON.stringify(zone)}`);
    return `data/${c.toLowerCase()}/d/${zone}.json`;
  },
  history: (c: CountryCode, zone: string) => {
    if (!isSafeZone(zone)) throw new Error(`code de zone invalide : ${JSON.stringify(zone)}`);
    return `data/${c.toLowerCase()}/h/${zone}.json`;
  },
  trend: (c: CountryCode) => `data/${c.toLowerCase()}/trend.json`,
};

// ---------------------------------------------------------------------------------------------
// meta.json

export type CountryStatus =
  /** Données fraîches issues de la source principale. */
  | 'ok'
  /** Source principale en échec : données issues de la source de secours. */
  | 'fallback'
  /** Toutes les sources en échec : republication de la dernière version valide. */
  | 'stale';

export interface CountryMeta {
  status: CountryStatus;
  /** Identifiant de la source effectivement utilisée (ex. "ods-json", "roulez-eco-xml", "previous"). */
  source: string;
  /** Heure (ISO UTC) de production du flux source, quand la source la fournit. */
  sourceAt: string | null;
  /** Heure (ISO UTC) à laquelle le pipeline a obtenu ces données. */
  fetchedAt: string;
  stations: number;
  withPrice: number;
  /** Stations rattachées à une marque connue (hors "Autres / Indépendants"). */
  branded: number;
  note?: string;
}

export interface Meta {
  schema: number;
  generatedAt: string;
  countries: Partial<Record<CountryCode, CountryMeta>>;
}

// ---------------------------------------------------------------------------------------------
// {fr,es}/stations.json : toutes les stations d'un pays, en colonnes (compact + rapide à décoder).

export const FLAG_HIGHWAY = 1;
export const FLAG_AUTOMATE_24 = 2;

export interface StationsFile {
  schema: number;
  country: CountryCode;
  generatedAt: string;
  /** Ordre des carburants dans `price` / `time` / masques de rupture. */
  fuels: FuelCode[];
  /** Table des marques ; la colonne `brand` contient des index dans cette table. */
  brands: string[];
  /** Table des zones de détail (départements FR / provinces ES) ; la colonne `zone` y fait référence. */
  zones: string[];
  id: number[];
  /** Latitude / longitude × 1e5, arrondies. */
  lat: number[];
  lon: number[];
  brand: number[];
  zone: number[];
  /** Index dans `communes` de zones.json, -1 si inconnu. */
  commune: number[];
  /** Bits FLAG_*. */
  flags: number[];
  /** Masque de bits des services (cf. shared/services.ts). */
  services: number[];
  /** Une colonne par carburant : prix en millièmes d'euro, 0 = non vendu / inconnu. */
  price: number[][];
  /** Une colonne par carburant : heure de mise à jour du prix en minutes epoch, 0 = inconnue. */
  time: number[][];
  /** Masques de bits par carburant (bit i = fuels[i]). */
  ruptTemp: number[];
  ruptDef: number[];
  /** Index dans `schedules`, -1 si horaires inconnus (D53). Absents des fichiers publiés avant D53. */
  hours?: number[];
  /** Semaines d'horaires distinctes : beaucoup de stations ont les mêmes. */
  schedules?: DayHours[][];
}

// ---------------------------------------------------------------------------------------------
// {fr,es}/zones.json : découpage administratif pour le panneau et l'autocomplétion.

export interface ZonesFile {
  schema: number;
  country: CountryCode;
  /** [code, nom] — régions FR / comunidades autónomas ES. */
  regions: [string, string][];
  /** [code, nom, codeRégion] — départements FR / provincias ES. */
  deps: [string, string, string][];
  /** [code, nom, codeDépartement, lat×1e5, lon×1e5] — uniquement les communes ayant au moins une station. */
  communes: [string, string, string, number, number][];
}

// ---------------------------------------------------------------------------------------------
// {fr,es}/d/{zone}.json : détail des stations d'un département / d'une province.

/** Plages d'ouverture d'un jour en minutes depuis minuit ; 0 = fermé ; null = inconnu. */
export type DayHours = [number, number][] | 0 | null;

export interface Hours {
  /** Index 0 = lundi … 6 = dimanche. */
  days: DayHours[];
}

export interface StationDetail {
  /** Nom propre de la station (référentiel / OSM / Rótulo), si connu. */
  name?: string;
  addr: string;
  cp: string;
  city: string;
  hours?: Hours;
  /** Ruptures : carburant -> [type, début en minutes epoch (0 = inconnu)]. "t" = temporaire, "d" = définitive. */
  rupt?: Partial<Record<FuelCode, ['t' | 'd', number]>>;
  /** Carburants hors tuiles : [libellé, prix millièmes, heure minutes epoch (0 = globale)]. */
  other?: [string, number, number][];
}

export interface DetailsFile {
  schema: number;
  country: CountryCode;
  zone: string;
  items: Record<string, StationDetail>;
}

// ---------------------------------------------------------------------------------------------
// {fr,es}/h/{zone}.json : historique des prix sur un an (history.yml, D48).

/** Durée d'historique publiée. */
export const HISTORY_DAYS = 365;

export interface HistoryFile {
  schema: number;
  country: CountryCode;
  zone: string;
  /** Premier et dernier jours couverts, en jours depuis l'epoch (calendrier local du pays). */
  from: number;
  to: number;
  /** Ordre des carburants : les clés des séries y font référence. */
  fuels: FuelCode[];
  /**
   * id de station -> index de carburant -> points de changement à plat [j, p, dj, dp, dj, dp…] :
   * jour depuis `from` et prix en millièmes d'euro pour le premier, puis écarts avec le précédent.
   * Un prix vaut jusqu'au point suivant ; plusieurs changements le même jour : le dernier compte.
   */
  items: Record<string, Record<string, number[]>>;
}

// ---------------------------------------------------------------------------------------------
// {fr,es}/trend.json : prix moyen national jour par jour, tiré de l'historique (D54).

export interface TrendFile {
  schema: number;
  country: CountryCode;
  from: number;
  to: number;
  fuels: FuelCode[];
  /** Par carburant, un prix moyen par jour en millièmes d'euro (dixièmes gardés) ; 0 = trop peu de stations. */
  avg: number[][];
}
