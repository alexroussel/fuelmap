/**
 * Services FR (valeurs exactes du flux officiel). La position dans ce tableau donne le bit
 * dans la colonne `services` des fichiers publiés : ajouter en fin uniquement, ne jamais réordonner.
 */
export const SERVICES: readonly { id: string; label: string; source: string }[] = [
  { id: 'gaz', label: 'Gaz domestique', source: 'Vente de gaz domestique (Butane, Propane)' },
  { id: 'cb24', label: 'Automate CB 24/24', source: 'Automate CB 24/24' },
  { id: 'gonflage', label: 'Gonflage', source: 'Station de gonflage' },
  { id: 'boutique', label: 'Boutique alimentaire', source: 'Boutique alimentaire' },
  { id: 'pl', label: 'Piste poids lourds', source: 'Piste poids lourds' },
  { id: 'dab', label: 'Distributeur de billets', source: 'DAB (Distributeur automatique de billets)' },
  { id: 'boutique-na', label: 'Boutique non alimentaire', source: 'Boutique non alimentaire' },
  { id: 'additive', label: 'Carburant additivé', source: 'Carburant additivé' },
  { id: 'lavage-auto', label: 'Lavage automatique', source: 'Lavage automatique' },
  { id: 'wc', label: 'Toilettes', source: 'Toilettes publiques' },
  { id: 'lavage-manuel', label: 'Lavage manuel', source: 'Lavage manuel' },
  { id: 'colis', label: 'Relais colis', source: 'Relais colis' },
  { id: 'emporter', label: 'Restauration à emporter', source: 'Restauration à emporter' },
  { id: 'laverie', label: 'Laverie', source: 'Laverie' },
  { id: 'location', label: 'Location de véhicule', source: 'Location de véhicule' },
  { id: 'additifs', label: "Vente d'additifs", source: "Vente d'additifs carburants" },
  { id: 'wifi', label: 'Wifi', source: 'Wifi' },
  { id: 'reparation', label: 'Réparation / entretien', source: 'Services réparation / entretien' },
  { id: 'restaurant', label: 'Restauration sur place', source: 'Restauration sur place' },
  { id: 'ev', label: 'Bornes électriques', source: 'Bornes électriques' },
  { id: 'fioul', label: 'Fioul domestique', source: 'Vente de fioul domestique' },
  { id: 'petrole', label: 'Pétrole lampant', source: 'Vente de pétrole lampant' },
  { id: 'bebe', label: 'Espace bébé', source: 'Espace bébé' },
  { id: 'bar', label: 'Bar', source: 'Bar' },
  { id: 'douches', label: 'Douches', source: 'Douches' },
  { id: 'camping-car', label: 'Aire de camping-cars', source: 'Aire de camping-cars' },
  { id: 'gnv', label: 'GNV', source: 'GNV' },
];

const BIT_BY_SOURCE = new Map(SERVICES.map((s, i) => [s.source, i]));

/** Encode une liste de services du flux en masque de bits ; renvoie aussi les libellés inconnus. */
export function encodeServices(list: readonly string[]): { mask: number; unknown: string[] } {
  let mask = 0;
  const unknown: string[] = [];
  for (const s of list) {
    const bit = BIT_BY_SOURCE.get(s.trim());
    if (bit === undefined) unknown.push(s);
    else mask |= 1 << bit;
  }
  return { mask: mask >>> 0, unknown };
}

export function decodeServices(mask: number): string[] {
  const out: string[] = [];
  SERVICES.forEach((s, i) => {
    if (mask & (1 << i)) out.push(s.id);
  });
  return out;
}
