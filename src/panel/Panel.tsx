import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import { FUELS } from '../../shared/fuels';
import type { CountryCode, Meta, ZonesFile } from '../../shared/schema';
import type { StationTable } from '../data';
import { zoneCandidates, type PriceStats } from '../filter';
import { euro, int } from '../format';
import { MODE_LABELS, SEARCH_PLACEHOLDERS, defaultBrands, type Selection, type ZoneMode } from '../state';
import { COARSE_ACCURACY_M, accuracyLabel } from '../geo';
import { zoneLabel, type Fill } from '../fill';
import { activeCount } from '../advanced';
import { AdvancedFilters } from './AdvancedFilters';
import { BrandFilter } from './BrandFilter';
import { Calculator } from './Calculator';
import { DetourCalc } from './DetourCalc';
import type { Detours, Trip } from '../detour';
import { ZoneSearch } from './ZoneSearch';

interface Props {
  sel: Selection;
  update: (patch: Partial<Selection>) => void;
  meta: Meta;
  table: StationTable;
  zones: ZonesFile;
  brandCounts: Map<string, number>;
  unknownHours: number;
  /** Statistiques de toute la sélection (pas seulement la partie visible). */
  stats: PriceStats | null;
  shown: number;
  fill: Fill;
  onFill: (f: Fill) => void;
  trip: Trip;
  onTrip: (t: Trip) => void;
  detours: Detours | null;
  road: { busy: boolean; error: string | null; run: () => void };
  onPick: (i: number) => void;
  locate: { busy: boolean; error: string | null; accuracy: number | null; run: () => void };
  expanded: boolean;
  onToggleExpanded: () => void;
  view: 'map' | 'list' | 'stats';
  onView: (v: 'map' | 'list' | 'stats') => void;
  /** Bandeau de fraîcheur des données. */
  freshness: ComponentChildren;
  onAbout: () => void;
}

const COUNTRIES: [CountryCode, string][] = [
  ['FR', 'France'],
  ['ES', 'Espagne'],
];


export function Panel({ sel, update, meta, table, zones, brandCounts, unknownHours, stats, shown, fill, onFill, trip, onTrip, detours, onPick, road, locate, expanded, onToggleExpanded, view, onView, freshness, onAbout }: Props) {
  const filters = activeCount(sel.filters, sel.country);
  const searchMode = sel.mode === 'region' || sel.mode === 'dep' || sel.mode === 'city' ? sel.mode : null;
  const candidates = useMemo(() => (searchMode ? zoneCandidates(table, zones, searchMode) : []), [table, zones, searchMode]);
  const selectedZone = candidates.find((c) => c.code === sel.zone) ?? null;

  return (
    <aside class={`panel ${expanded ? 'expanded' : ''}`} aria-label="Sélection">
      <button type="button" class="sheet-handle" onClick={onToggleExpanded} aria-expanded={expanded}>
        <span class="grip" />
        <span class="sr-only">{expanded ? 'Réduire les filtres' : 'Afficher les filtres'}</span>
      </button>

      <header class="panel-head">
        <div class="head-row">
          <h1>Carburants</h1>
          <div class="view-toggle" role="group" aria-label="Affichage">
            <button type="button" class={view === 'map' ? 'active' : ''} aria-pressed={view === 'map'} onClick={() => onView('map')}>
              Carte
            </button>
            <button type="button" class={view === 'list' ? 'active' : ''} aria-pressed={view === 'list'} onClick={() => onView('list')}>
              Liste
            </button>
            <button type="button" class={view === 'stats' ? 'active' : ''} aria-pressed={view === 'stats'} onClick={() => onView('stats')}>
              Stats
            </button>
          </div>
        </div>
        <p class="summary" aria-live="polite">
          {stats ? (
            <>
              <b>{int(shown)}</b> stations · min <b>{euro(stats.min)}</b> · moy {euro(stats.avg)} · max {euro(stats.max)}
            </>
          ) : sel.mode === 'near' && !sel.near ? (
            'Autorisez la géolocalisation pour voir les stations autour de vous.'
          ) : (
            'Aucune station pour cette sélection.'
          )}
        </p>
        {freshness}
      </header>

      <section class="fuels" aria-label="Carburant">
        {table.fuels.map((f) => (
          <button
            type="button"
            key={f}
            class={`fuel-tile ${sel.fuel === f ? 'active' : ''}`}
            style={{ '--fuel': FUELS[f].color }}
            aria-pressed={sel.fuel === f}
            onClick={() => update({ fuel: f })}
          >
            {FUELS[f].label}
          </button>
        ))}
      </section>

      {/* Bouton pour déplier ou replier le panneau (pays, zone, marques sont dans le corps) ;
          la flèche, qui dépend du sens d'ouverture (bas sur ordinateur, haut sur mobile), est en CSS. */}
      <button type="button" class="sheet-toggle" onClick={onToggleExpanded} aria-expanded={expanded}>
        {expanded ? 'Réduire' : `${sel.country === 'ES' ? 'Espagne' : 'France'} · ${filters ? `${filters} filtre${filters > 1 ? 's' : ''} actif${filters > 1 ? 's' : ''}` : 'zone · filtres · marques'}`}
      </button>

      <div class="panel-body">
        <section class="countries" aria-label="Pays">
          {COUNTRIES.map(([c, label]) => {
            const available = !!meta.countries[c];
            return (
              <button
                type="button"
                key={c}
                class={`country-tile ${sel.country === c && sel.mode !== 'near' ? 'active' : ''}`}
                disabled={!available}
                title={available ? label : `${label} : bientôt disponible`}
                onClick={() => update({ country: c, mode: 'country', zone: null, brands: defaultBrands(c) })}
              >
                <b>{c}</b>
                <span>{label}</span>
              </button>
            );
          })}
          <button type="button" class={`country-tile near ${sel.mode === 'near' ? 'active' : ''}`} onClick={locate.run} disabled={locate.busy}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <circle cx="12" cy="12" r="3.2" fill="currentColor" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
              <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2" />
            </svg>
            <span>{locate.busy && locate.accuracy === null ? 'Localisation…' : 'Autour de moi'}</span>
          </button>
        </section>
        {locate.error && <p class="error small">{locate.error}</p>}
        {sel.mode === 'near' && locate.accuracy !== null && (
          <p class={`small ${locate.accuracy > COARSE_ACCURACY_M ? 'warn' : 'muted'}`}>
            Position {accuracyLabel(locate.accuracy)}
            {locate.busy ? ' · affinage…' : ''}
            {locate.accuracy > COARSE_ACCURACY_M && !locate.busy
              ? ' : approximative (réseau). Activez la localisation précise / le GPS de l’appareil puis réessayez.'
              : ''}
          </p>
        )}

        {sel.mode === 'near' ? (
          <section class="radius">
            <label for="radius">
              Rayon : <b>{sel.radiusKm} km</b>
            </label>
            <input
              id="radius"
              type="range"
              min={1}
              max={50}
              step={1}
              value={sel.radiusKm}
              onInput={(e) => update({ radiusKm: Number((e.target as HTMLInputElement).value) })}
            />
          </section>
        ) : (
          <section class="zone">
            <div class="modes" role="tablist" aria-label="Mode de zone">
              {(Object.entries(MODE_LABELS[sel.country]) as [Exclude<ZoneMode, 'near'>, string][]).map(([m, label]) => (
                <button
                  type="button"
                  role="tab"
                  key={m}
                  aria-selected={sel.mode === m}
                  class={sel.mode === m ? 'active' : ''}
                  onClick={() => update({ mode: m, zone: null })}
                >
                  {label}
                </button>
              ))}
            </div>
            {searchMode && (
              <ZoneSearch
                key={searchMode}
                candidates={candidates}
                selected={selectedZone}
                placeholder={SEARCH_PLACEHOLDERS[sel.country][searchMode]}
                onSelect={(code) => update({ zone: code })}
              />
            )}
          </section>
        )}

        <Calculator fill={fill} onChange={onFill} stats={stats} zone={zoneLabel(view === 'stats' ? { ...sel, mode: 'country', zone: null } : sel, zones)} fuel={FUELS[sel.fuel].label}>
          {view === 'stats' ? null : sel.mode === 'near' && sel.near ? (
            <DetourCalc table={table} zones={zones} fill={fill} trip={trip} onTrip={onTrip} detours={detours} onPick={onPick} road={road} />
          ) : (
            <p class="small muted">Pour compter le trajet jusqu'à la station, choisissez « Autour de moi ».</p>
          )}
        </Calculator>

        <AdvancedFilters country={sel.country} value={sel.filters} onChange={(filters) => update({ filters })} unknown={unknownHours} />

        <section aria-label="Marques">
          <h2>Marques</h2>
          <BrandFilter defaults={defaultBrands(sel.country)} available={table.brands} counts={brandCounts} value={sel.brands} onChange={(brands) => update({ brands })} />
        </section>

        <footer class="panel-foot small muted">
          <p>
            Prix : Ministère de l'Économie (Licence Ouverte) · enseignes et fond de carte : © contributeurs OpenStreetMap (ODbL),
            OpenFreeMap.
          </p>
          <p>
            <button type="button" class="link" onClick={onAbout}>
              Sources, licences et confidentialité
            </button>
          </p>
        </footer>
      </div>
    </aside>
  );
}
