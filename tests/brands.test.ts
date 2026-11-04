import { describe, expect, it } from 'vitest';
import { BRANDS, BRAND_BY_ID, DEFAULT_BRANDS, FAMILIES, OTHER_BRAND, brandFromName, brandFromWikidata, resolveBrand } from '../shared/brands';
import { fold } from '../shared/text';

/** Cas réels relevés dans le référentiel data.gouv, les tags OSM et les Rótulos espagnols (03/11/2026). */
const CASES: [string, string | null][] = [
  // --- Groupe TotalEnergies
  ['TotalEnergies', 'total'],
  ['Total', 'total'],
  ['TOTAL', 'total'],
  ['Total Energies', 'total'],
  ['Total Energie', 'total'],
  ['TotalÉnergies', 'total'],
  ['Total Contact', 'total'],
  ['Total Excellium', 'total'],
  ['Total Avesnes', 'total'],
  ['Relais TotalEnergies du Lac', 'total'],
  ['Elf', 'total'],
  ['Total Access', 'total-access'],
  ['TotalEnergies Access', 'total-access'],
  ['TotalÉnergies Access', 'total-access'],
  ['Total Petrol Access', 'total-access'],
  ['Elan', 'elan'],
  ['Élan', 'elan'],
  ['AS 24', 'as24'],
  ['AS24', 'as24'],
  // --- Grande distribution FR
  ['Intermarché', 'intermarche'],
  ['Intermarché Contact', 'intermarche'],
  ['Station Service Intermarché', 'intermarche'],
  ['Station-Essence Intermarché', 'intermarche'],
  ['Les Mousquetaires', 'intermarche'],
  ['Mousquetaire', 'intermarche'],
  ['Netto', 'netto'],
  ['Carrefour', 'carrefour'],
  ['Carrefour Market', 'carrefour'],
  ['carrefour market', 'carrefour'],
  ['Carrefour Contact', 'carrefour'],
  ['Station essence Carrefour', 'carrefour'],
  ['E.Leclerc', 'leclerc'],
  ['E. Leclerc', 'leclerc'],
  ['E-LECLERC', 'leclerc'],
  ['E.LECLERC HIPERMERCADO', 'leclerc'],
  ['Système U', 'systeme-u'],
  ['Super U', 'systeme-u'],
  ['Hyper U', 'systeme-u'],
  ['Hyper-U', 'systeme-u'],
  ['U Express', 'systeme-u'],
  ['U', 'systeme-u'],
  ['Station U', 'systeme-u'],
  ['La Station U', 'systeme-u'],
  ['La station u', 'systeme-u'],
  ['U Carburant', 'systeme-u'],
  ['Système U;Super U', 'systeme-u'],
  ['Auchan', 'auchan'],
  ['Casino', 'casino'],
  ['Géant Casino', 'casino'],
  ['C. C. Cora', 'cora'],
  // --- Pétroliers
  ['Esso', 'esso'],
  ['Esso Express', 'esso'],
  ['BP', 'bp'],
  ['Shell', 'shell'],
  ['Avia', 'avia'],
  ['AVIA', 'avia'],
  ['Avia Xpress', 'avia'],
  ['AviaXpress', 'avia'],
  ['AVIA XPress', 'avia'],
  ['Eni', 'eni'],
  ['Agip', 'eni'],
  ['Dyneff', 'dyneff'],
  ['Vito', 'vito'],
  // --- Espagne (Rótulo brut, espaces et raisons sociales compris)
  ['REPSOL', 'repsol'],
  ['REPSOL ', 'repsol'],
  ['REPSOL BUTANO', 'repsol'],
  ['CAMPSA', 'campsa'],
  ['CAMPSA EXPRESS', 'campsa'],
  ['PETRONOR', 'petronor'],
  ['CEPSA', 'moeve'],
  ['MOEVE', 'moeve'],
  [' MOEVE', 'moeve'],
  ['CEPSA-MOEVE', 'moeve'],
  ['GRUPO CACHO - MOEVE', 'moeve'],
  ['INLOCOR S.L. "CEPSA"', 'moeve'],
  ['GALP', 'galp'],
  ['GALP ', 'galp'],
  ['BALLENOIL', 'ballenoil'],
  ['PLENOIL', 'plenoil'],
  ['PLENERGY', 'plenoil'],
  ['PETROPRIX', 'petroprix'],
  ['BP OIL ESPAÑA, S.A.U.', 'bp'],
  ['BP BENIDORM', 'bp'],
  ['"BP"', 'bp'],
  ['SHELL', 'shell'],
  ['Q8', 'q8'],
  ['BONAREA', 'bonarea'],
  ['bonÀrea', 'bonarea'],
  ['ALCAMPO', 'alcampo'],
  ['ALCAMPO S.A.', 'alcampo'],
  ['E.S. ALCAMPO SANT BOI', 'alcampo'],
  ['EROSKI', 'eroski'],
  ['DISA', 'disa'],
  ['CARREFOUR', 'carrefour'],
  ['SUPECO', 'carrefour'],
  ['ESCLATOIL', 'esclatoil'],
  ['AN ENERGETICOS', 'an-energeticos'],
  ['AN ENERGÉTICOS TUDELA', 'an-energeticos'],
  ['VALCARCE', 'valcarce'],
  ['AGLA', 'agla'],
  ['HAM', 'ham'],
  ['GASEXPRESS', 'gasexpress'],
  ['GAS EXPRESS', 'gasexpress'],
  ['BEROIL', 'beroil'],
  ['MEROIL', 'meroil'],
  ['TAMOIL', 'tamoil'],
  ['PETROCAT DIRECTE', 'petrocat'],
  ['GM OIL', 'gmoil'],
  ['GMOIL', 'gmoil'],
  ['E.S. LOS PINOS', null], // nom générique de station
  ['ESTACION DE SERVICIO SAN JUAN', null],
  ['HAMEAU DU LAC', null], // « HAM » seulement en mot isolé
  // --- Inconnus / pièges : ne doivent PAS être rattachés à une marque
  ['Indépendante', null],
  ['Independent', null],
  ['(SIN RÓTULO)', null],
  ['Nº 10.935', null],
  ['Garage Delmas', null],
  ['Chez Chouchou', null],
  ['BP FELANITX', 'bp'], // contient "ELAN" mais c'est bien un BP
  ['ADELFAS OIL', null], // contient "ELF"
  ['DELFINOIL', null],
  ['TOTALGAZ', null], // pas "TOTAL" isolé
  ['SUPERUSOL', null],
  ['Uberbaum', null],
  ['B.P. 12 Garage du Centre', null], // boîte postale, pas BP
  ['', null],
];

describe('brandFromName', () => {
  it.each(CASES)('%j -> %s', (name, expected) => {
    expect(brandFromName(name)).toBe(expected);
  });

  it('accepte null / undefined', () => {
    expect(brandFromName(null)).toBeNull();
    expect(brandFromName(undefined)).toBeNull();
  });
});

describe('brandFromWikidata', () => {
  it('rattache les Q-ids connus', () => {
    expect(brandFromWikidata('Q154037')).toBe('total');
    expect(brandFromWikidata('Q57980752')).toBe('elan');
    expect(brandFromWikidata('Q2819394')).toBe('as24');
    expect(brandFromWikidata('Q999999999')).toBeNull();
    expect(brandFromWikidata('Q999;Q3153200')).toBe('intermarche');
  });
});

describe('resolveBrand', () => {
  it('prend le premier nom reconnu', () => {
    expect(resolveBrand(['Garage Delmas', 'Total Access'])).toBe('total-access');
  });
  it('se rabat sur Wikidata puis sur "autres"', () => {
    expect(resolveBrand(['Relais du Lac'], 'Q57980752')).toBe('elan');
    expect(resolveBrand(['Relais du Lac'], null)).toBe(OTHER_BRAND);
    expect(resolveBrand([])).toBe(OTHER_BRAND);
  });
  it('le nom prime sur Wikidata (Total Access partage le Q-id de TotalEnergies)', () => {
    expect(resolveBrand(['Total Access'], 'Q154037')).toBe('total-access');
  });
});

describe('catalogue', () => {
  it('toutes les règles pointent vers une marque du catalogue', () => {
    for (const [, expected] of CASES) if (expected) expect(BRAND_BY_ID.has(expected)).toBe(true);
  });
  it('identifiants uniques', () => {
    expect(new Set(BRANDS.map((b) => b.id)).size).toBe(BRANDS.length);
  });
  it('le groupe TotalEnergies regroupe ses enseignes, AS 24 compris', () => {
    const fam = FAMILIES.find((f) => f.id === 'totalenergies');
    expect(fam?.brands).toEqual(['total', 'total-access', 'elan', 'as24']);
    expect(DEFAULT_BRANDS).toEqual(fam?.brands);
  });
});

describe('fold', () => {
  it('replie accents, casse et ponctuation', () => {
    expect(fold('E.Leclerc')).toBe('E LECLERC');
    expect(fold('BP OIL ESPAÑA, S.A.U.')).toBe('BP OIL ESPANA S A U');
    expect(fold("L'Isle-d'Abeau")).toBe('L ISLE D ABEAU');
  });
});
