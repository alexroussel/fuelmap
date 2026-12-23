// Alertes de prix (D57) : compare les prix publiés et les nouveaux. Aucun état à conserver.
import { BRAND_BY_ID } from '../../shared/brands';
import { FUELS } from '../../shared/fuels';
import type { StationsFile, ZonesFile } from '../../shared/schema';
import { distanceKm } from '../../src/filter';
import type { Config, Rule } from './config';

/** Un prix plus ancien est ignoré : un oubli à 1,20 € masquerait toutes les vraies baisses. */
const MAX_AGE_MIN = 15 * 24 * 60;
/** Déjà sous le seuil : nouvelle alerte seulement si le meilleur prix baisse encore d'un centime. */
export const STEP = 10;

export interface Offer {
  price: number;
  i: number;
  km: number;
}

export interface Notice {
  title: string;
  message: string;
  click?: string;
}

/** Stations du rayon qui ont ce carburant, de la moins chère à la plus chère. */
export function offers(t: StationsFile, r: Rule, now: number): Offer[] {
  const fi = t.fuels.indexOf(r.fuel);
  if (fi < 0) return [];
  const bit = 1 << fi;
  const out: Offer[] = [];
  t.id.forEach((_, i) => {
    const price = t.price[fi]![i]!;
    if (!price || (t.ruptTemp[i]! | t.ruptDef[i]!) & bit || now / 60e3 - t.time[fi]![i]! > MAX_AGE_MIN) return;
    const km = distanceKm(r.place.lat, r.place.lon, t.lat[i]! / 1e5, t.lon[i]! / 1e5);
    if (km <= r.km) out.push({ price, i, km });
  });
  return out.sort((a, b) => a.price - b.price || a.km - b.km);
}

/** Alerte quand le meilleur prix passe sous le seuil, ou y baisse encore d'au moins un centime. */
export function crossed(r: Rule, before: number | null, after: number | null): boolean {
  if (after === null || after > r.max) return false;
  return before === null || before > r.max || before - after >= STEP;
}

const euro = (m: number) => `${(m / 1000).toFixed(3).replace('.', ',')} €`;
const offerLine = (o: Offer, t: StationsFile, z: ZonesFile) =>
  `${euro(o.price)} · ${BRAND_BY_ID.get(t.brands[t.brand[o.i]!]!)?.label ?? 'Station'}, ${z.communes[t.commune[o.i]!]?.[1] ?? '?'} (${Math.round(o.km)} km)`;

export function notices(c: Config, before: StationsFile, after: StationsFile, z: ZonesFile, siteUrl: string | null, now = Date.now()): Notice[] {
  return c.rules.flatMap((r) => {
    const list = offers(after, r, now);
    if (!crossed(r, offers(before, r, now)[0]?.price ?? null, list[0]?.price ?? null)) return [];
    const best = list.filter((o) => o.price <= r.max).slice(0, 3);
    return [{
      title: `${FUELS[r.fuel].label} à ${euro(best[0]!.price)} près de ${r.place.name}`,
      message: `${best.map((o) => offerLine(o, after, z)).join('\n')}\nSeuil : ${euro(r.max)}, rayon ${r.km} km`,
      click: siteUrl ? `${siteUrl.replace(/\/?$/, '/')}?pays=FR&zone=city:${r.place.code}&carburant=${r.fuel}` : undefined,
    }];
  });
}

/** Message d'essai : meilleur prix actuel de chaque alerte, et lignes à corriger. */
export function testNotice(c: Config, t: StationsFile, z: ZonesFile, now = Date.now()): Notice {
  const lines = c.rules.map((r) => {
    const o = offers(t, r, now)[0];
    return `${FUELS[r.fuel].label} ≤ ${euro(r.max)}, ${r.place.name} ${r.km} km : ${o ? `actuellement ${offerLine(o, t, z)}` : 'aucun prix'}`;
  });
  return {
    title: `Alertes carburant : ${c.errors.length ? 'à corriger' : c.rules.length ? 'tout est prêt' : 'aucune configurée'}`,
    message: [...lines, ...c.errors.map((e) => `Ligne ${e.line} : ${e.text}`)].join('\n') || 'Ajoutez une ligne, par exemple : gazole 1,75 Toulouse (31) 10 km',
  };
}
