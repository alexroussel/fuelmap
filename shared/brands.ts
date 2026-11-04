import { fold } from './text';

/**
 * Catalogue des marques (FR + ES), regroupées en familles filtrables.
 * Les identifiants sont publiés dans les fichiers de données : ne pas les renommer.
 */
export interface BrandDef {
  id: string;
  label: string;
  family: string;
}

export interface FamilyDef {
  id: string;
  label: string;
  brands: string[];
}

const B = (id: string, label: string, family = id): BrandDef => ({ id, label, family });

export const OTHER_BRAND = 'other';

export const BRANDS: BrandDef[] = [
  B('total', 'TotalEnergies', 'totalenergies'),
  B('total-access', 'TotalEnergies Access', 'totalenergies'),
  B('elan', 'Elan', 'totalenergies'),
  B('as24', 'AS 24 (poids lourds)', 'totalenergies'),
  B('intermarche', 'Intermarché', 'intermarche'),
  B('netto', 'Netto', 'intermarche'),
  B('carrefour', 'Carrefour'),
  B('leclerc', 'E.Leclerc'),
  B('systeme-u', 'Système U'),
  B('auchan', 'Auchan', 'auchan'),
  B('alcampo', 'Alcampo', 'auchan'),
  B('esso', 'Esso'),
  B('bp', 'BP'),
  B('shell', 'Shell'),
  B('avia', 'Avia'),
  B('eni', 'Eni'),
  B('dyneff', 'Dyneff'),
  B('casino', 'Casino'),
  B('cora', 'Cora'),
  B('vito', 'Vito'),
  B('repsol', 'Repsol', 'repsol'),
  B('campsa', 'Campsa', 'repsol'),
  B('petronor', 'Petronor', 'repsol'),
  B('moeve', 'Moeve (ex-Cepsa)'),
  B('galp', 'Galp'),
  B('ballenoil', 'Ballenoil'),
  B('plenoil', 'Plenoil / Plenergy'),
  B('petroprix', 'Petroprix'),
  B('q8', 'Q8'),
  B('bonarea', 'bonÀrea'),
  B('eroski', 'Eroski'),
  B('disa', 'DISA'),
  B('esclatoil', 'Esclatoil'),
  B('an-energeticos', 'AN Energéticos'),
  B('valcarce', 'Valcarce'),
  B('agla', 'Agla'),
  B('ham', 'HAM'),
  B('gasexpress', 'GasExpress'),
  B('beroil', 'Beroil'),
  B('meroil', 'Meroil'),
  B('tamoil', 'Tamoil'),
  B('petrocat', 'Petrocat'),
  B('gmoil', 'GM Oil'),
  B(OTHER_BRAND, 'Autres / Indépendants'),
];

export const BRAND_BY_ID = new Map(BRANDS.map((b) => [b.id, b]));

const FAMILY_LABELS: Record<string, string> = {
  totalenergies: 'Groupe TotalEnergies',
  intermarche: 'Intermarché',
  auchan: 'Auchan',
  repsol: 'Groupe Repsol',
};

export const FAMILIES: FamilyDef[] = (() => {
  const out = new Map<string, FamilyDef>();
  for (const b of BRANDS) {
    let f = out.get(b.family);
    if (!f) {
      f = { id: b.family, label: FAMILY_LABELS[b.family] ?? b.label, brands: [] };
      out.set(b.family, f);
    }
    f.brands.push(b.id);
  }
  return [...out.values()];
})();

/** Sélection par défaut du filtre marques : le groupe TotalEnergies, AS 24 compris (désactivable). */
export const DEFAULT_BRANDS = ['total', 'total-access', 'elan', 'as24'];

/**
 * Règles appliquées dans l'ordre au nom replié (cf. `fold`). La première qui correspond gagne,
 * donc les plus spécifiques passent en premier (Total Access avant Total, Campsa avant Repsol…).
 */
const RULES: [string, RegExp][] = [
  ['as24', /^AS ?24\b/],
  ['total-access', /\bTOTAL ?(ENERGIES? )?ACCESS\b|^TOTAL\b.*\bACCESS\b/],
  ['elan', /^(STATION |RELAIS )?ELAN\b/],
  ['total', /^(TOTAL|ELF)\b|\bTOTAL ?ENERGIES?\b/],
  ['netto', /^NETTO\b/],
  ['intermarche', /\bINTERMARCHE\b|^(LES )?MOUSQUETAIRES?\b/],
  // Supeco : enseigne discount de Carrefour en Espagne.
  ['carrefour', /\bCARREFOUR\b|^SUPECO\b/],
  ['leclerc', /\bLECLERC\b/],
  ['systeme-u', /^(SYSTEME|SUPER|HYPER) ?U\b|^U (EXPRESS|CARBURANTS?)\b|^(LA )?STATION U\b|^MAGASINS? U\b|^U$/],
  ['alcampo', /\bALCAMPO\b/],
  ['auchan', /\bAUCHAN\b/],
  ['esso', /\bESSO\b/],
  ['bp', /\bBP\b/],
  ['shell', /\bSHELL\b/],
  ['avia', /^AVIA(XPRESS)?\b/],
  ['eni', /^(ENI|AGIP)\b/],
  ['dyneff', /\bDYNEFF\b/],
  ['casino', /^(GEANT )?CASINO\b/],
  ['cora', /^(C ?C ?)?CORA\b/],
  ['vito', /^VITO\b/],
  ['campsa', /\bCAMPSA\b/],
  ['petronor', /\bPETRONOR\b/],
  ['repsol', /\bREPSOL\b/],
  ['moeve', /\b(CEPSA|MOEVE)\b/],
  ['galp', /\bGALP\b/],
  ['ballenoil', /\bBALLENOIL\b/],
  ['plenoil', /\bPLEN(OIL|ERGY)\b/],
  ['petroprix', /\bPETROPRIX\b/],
  ['q8', /^Q8\b/],
  ['bonarea', /^BON ?AREA\b/],
  ['eroski', /\bEROSKI\b/],
  ['disa', /^DISA\b/],
  ['esclatoil', /^ESCLATOIL\b/],
  ['an-energeticos', /^AN ENERGETICOS\b/],
  ['valcarce', /\bVALCARCE\b/],
  ['agla', /^AGLA\b/],
  ['ham', /^HAM\b/],
  ['gasexpress', /^GAS ?EXPRESS\b/],
  ['beroil', /^BEROIL\b/],
  ['meroil', /^MEROIL\b/],
  ['tamoil', /\bTAMOIL\b/],
  ['petrocat', /^PETROCAT\b/],
  ['gmoil', /^GM ?OIL\b/],
];

/** Identifiants Wikidata (tag OSM `brand:wikidata`), utilisés quand aucun nom ne correspond. */
const WIKIDATA: Record<string, string> = {
  Q154037: 'total',
  Q57980752: 'elan',
  Q2819394: 'as24',
  Q3153200: 'intermarche',
  Q2720988: 'netto',
  Q217599: 'carrefour',
  Q2689639: 'carrefour',
  Q2940188: 'carrefour',
  Q1273376: 'leclerc',
  Q2529029: 'systeme-u',
  Q758603: 'auchan',
  Q867662: 'esso',
  Q2350336: 'esso',
  Q152057: 'bp',
  Q154950: 'shell',
  Q110716465: 'shell',
  Q300147: 'avia',
  Q565594: 'eni',
  Q377915: 'eni',
  Q16630266: 'dyneff',
  Q89029184: 'casino',
  Q2670967: 'casino',
  Q62536473: 'vito',
};

/** Marque d'un nom libre (référentiel, tag OSM, Rótulo espagnol), ou null si inconnue. */
export function brandFromName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  // Certaines valeurs OSM sont multiples ("Système U;Super U") : on teste chaque segment.
  for (const part of raw.split(';')) {
    const f = fold(part);
    if (!f) continue;
    for (const [id, re] of RULES) if (re.test(f)) return id;
  }
  return null;
}

export function brandFromWikidata(q: string | null | undefined): string | null {
  if (!q) return null;
  for (const part of q.split(';')) {
    const id = WIKIDATA[part.trim()];
    if (id) return id;
  }
  return null;
}

/** Résout la marque à partir de plusieurs noms candidats (par ordre de confiance) puis du Q-id Wikidata. */
export function resolveBrand(names: (string | null | undefined)[], wikidata?: string | null): string {
  for (const n of names) {
    const b = brandFromName(n);
    if (b) return b;
  }
  return brandFromWikidata(wikidata) ?? OTHER_BRAND;
}
