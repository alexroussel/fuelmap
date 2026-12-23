import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { About } from './About';
import { paths, type CountryCode, type Meta, type ZonesFile } from '../shared/schema';
import { loadJson, loadMeta, loadStations, type StationTable } from './data';
import { bounds, filterStations, priceStats, zonePredicate, type PriceStats } from './filter';
import { euro, int } from './format';
import { locateBest } from './geo';
import { ListView } from './list/ListView';
import { LIVE_MAX_STATIONS, countInBounds, liveRefreshFr } from './live';
import { MapView } from './map/MapView';
import { RAMP_CSS } from './map/layers';
import { Freshness, type LiveState } from './panel/Freshness';
import { Panel } from './panel/Panel';
import { StationPopup } from './popup/StationPopup';
import { COUNTRY_BOUNDS, type Selection } from './state';
import { initialSelection, persistSelection } from './urlstate';

function useMedia(query: string): boolean {
  const [match, setMatch] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const mq = matchMedia(query);
    const on = () => setMatch(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
    };
  }, []);
  return online;
}

interface CountryData {
  table: StationTable;
  zones: ZonesFile;
}


export function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [data, setData] = useState<Partial<Record<CountryCode, CountryData>>>({});
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<Selection>(initialSelection);
  const [visible, setVisible] = useState<PriceStats | null>(null);
  const [locate, setLocate] = useState<{ busy: boolean; error: string | null; accuracy: number | null }>({ busy: false, error: null, accuracy: null });
  const stopLocate = useRef<(() => void) | null>(null);
  useEffect(() => () => stopLocate.current?.(), []);
  // Mobile : feuille du bas fermée par défaut. Ordinateur : panneau ouvert, repliable (D47).
  const [expanded, setExpanded] = useState(false);
  const [folded, setFolded] = useState(() => readFolded());
  const [view, setView] = useState<'map' | 'list'>('map');
  const [focus, setFocus] = useState<{ i: number } | null>(null);
  const [live, setLive] = useState<LiveState | null>(null);
  const [viewBounds, setViewBounds] = useState<[number, number, number, number] | null>(null);
  const viewRef = useRef(viewBounds);
  viewRef.current = viewBounds;
  const dark = useMedia('(prefers-color-scheme: dark)');
  const mobile = useMedia('(max-width: 767px)');
  const online = useOnline();
  const [aboutOpen, setAboutOpen] = useState(false);

  const update = useCallback((patch: Partial<Selection>) => setSel((s) => ({ ...s, ...patch })), []);

  // Sélection reflétée dans l'URL (partage, favoris) et mémorisée pour la prochaine visite.
  useEffect(() => persistSelection(sel), [sel]);

  useEffect(() => {
    loadMeta()
      .then(setMeta)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  // Données du pays choisi, chargées à la demande.
  useEffect(() => {
    if (!meta?.countries[sel.country] || data[sel.country]) return;
    const c = sel.country;
    Promise.all([loadStations(c), loadJson<ZonesFile>(paths.zones(c))])
      .then(([table, zones]) => setData((d) => ({ ...d, [c]: { table, zones } })))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [meta, sel.country]);

  const current = data[sel.country];
  const fuelIndex = current ? current.table.fuels.indexOf(sel.fuel) : 0;
  const filtered = useMemo(() => (current ? filterStations(current.table, current.zones, sel) : null), [current, sel]);
  const stats = useMemo(() => (current && filtered ? priceStats(current.table, fuelIndex, filtered.indices) : null), [current, filtered, fuelIndex]);

  // Recadrage quand la zone change (pas quand le carburant ou les marques changent). Dépend de
  // `zones` et non de `current` : le rafraîchissement en direct remplace la table des prix, pas
  // les zones, et ne doit pas déplacer la carte.
  const fit = useMemo(() => {
    if (!current) return null;
    const { table: t, zones: z } = current;
    if (sel.mode === 'near' && sel.near) {
      const d = sel.radiusKm / 111.2;
      const dl = d / Math.cos((sel.near.lat * Math.PI) / 180);
      return { bounds: [sel.near.lon - dl, sel.near.lat - d, sel.near.lon + dl, sel.near.lat + d] as [number, number, number, number] };
    }
    if (sel.mode === 'country') return { bounds: COUNTRY_BOUNDS[sel.country] };
    const inZone = zonePredicate(t, z, sel);
    const idx: number[] = [];
    for (let i = 0; i < t.n; i++) if (inZone(i)) idx.push(i);
    const b = bounds(t, idx);
    return b ? { bounds: b, maxZoom: sel.mode === 'city' ? 13 : 11 } : null;
  }, [current?.zones, sel.country, sel.mode, sel.zone, sel.near, sel.radiusKm]);

  const runLocate = () => {
    stopLocate.current?.();
    setLocate({ busy: true, error: null, accuracy: null });
    stopLocate.current = locateBest(
      (fix) => {
        setLocate((l) => ({ ...l, accuracy: fix.accuracy }));
        update({ mode: 'near', zone: null, near: { lat: fix.lat, lon: fix.lon } });
      },
      () => setLocate((l) => ({ ...l, busy: false })),
      (error) => setLocate({ busy: false, error, accuracy: null }),
    );
  };

  // Quitter le mode « Autour de moi » arrête le suivi de position.
  useEffect(() => {
    if (sel.mode !== 'near') stopLocate.current?.();
  }, [sel.mode]);

  const liveBlocked = useMemo(() => {
    if (!current || !viewBounds) return 'carte non prête';
    const n = countInBounds(current.table, viewBounds);
    return n > LIVE_MAX_STATIONS ? `zoomez pour rafraîchir en direct (${int(n)} stations affichées, max ${int(LIVE_MAX_STATIONS)})` : null;
  }, [current, viewBounds]);

  const runLive = () => {
    const b = viewRef.current;
    if (!current || !b) return;
    const c = sel.country;
    setLive((l) => ({ at: l?.at ?? null, fetched: l?.fetched ?? 0, changed: l?.changed ?? 0, busy: true, error: null }));
    liveRefreshFr(current.table, b)
      .then((r) => {
        setData((d) => ({ ...d, [c]: { ...d[c]!, table: r.table } }));
        setLive({ busy: false, error: null, at: Date.now(), fetched: r.fetched, changed: r.changed });
      })
      .catch((e: unknown) =>
        setLive((l) => ({ at: l?.at ?? null, fetched: l?.fetched ?? 0, changed: l?.changed ?? 0, busy: false, error: `échec : ${e instanceof Error ? e.message : e}` })),
      );
  };

  const pick = (i: number) => {
    setView('map');
    setExpanded(false);
    setFocus({ i });
  };

  if (error) return <p class="fatal">Données indisponibles ({error}). En local, lancez <code>npm run data</code>.</p>;
  if (!meta || !current || !filtered) return <p class="loading">Chargement des stations…</p>;

  const padding = mobile ? { top: 60, right: 30, bottom: 200, left: 30 } : { top: 40, right: 40, bottom: 40, left: 420 };

  return (
    <div class="app">
      <MapView
        table={current.table}
        indices={filtered.indices}
        fuelIndex={fuelIndex}
        near={sel.mode === 'near' && sel.near ? { ...sel.near, radiusKm: sel.radiusKm, accuracy: locate.accuracy } : null}
        fit={fit}
        padding={padding}
        dark={dark}
        onVisibleStats={setVisible}
        renderPopup={(i) => <StationPopup table={current.table} zones={current.zones} i={i} fuel={sel.fuel} />}
        focus={focus}
        onView={setViewBounds}
      />
      {view === 'list' && (
        <ListView
          key={`${sel.country}-${sel.mode}-${sel.zone}-${sel.fuel}`}
          table={current.table}
          zones={current.zones}
          indices={filtered.indices}
          fuelIndex={fuelIndex}
          stats={stats}
          near={sel.mode === 'near' ? sel.near : null}
          onPick={pick}
        />
      )}
      <Panel
        sel={sel}
        update={update}
        meta={meta}
        table={current.table}
        zones={current.zones}
        brandCounts={filtered.brandCounts}
        stats={stats}
        shown={filtered.indices.length}
        locate={{ ...locate, run: runLocate }}
        expanded={mobile ? expanded : !folded}
        onToggleExpanded={() => (mobile ? setExpanded((e) => !e) : setFolded((f) => saveFolded(!f)))}
        view={view}
        onView={setView}
        onAbout={() => setAboutOpen(true)}
        freshness={
          meta.countries[sel.country] && (
            <Freshness
              country={sel.country}
              meta={meta.countries[sel.country]!}
              live={live}
              onLive={sel.country === 'FR' ? runLive : null}
              liveBlocked={liveBlocked}
              offline={!online}
            />
          )
        }
      />
      {visible && view === 'map' && (
        <div class="legend" aria-label="Légende des couleurs">
          <span>{euro(visible.lo)}</span>
          <i style={{ background: RAMP_CSS }} />
          <span>{euro(visible.hi)}</span>
          <small>
            relatifs à la zone affichée · ★ = moins cher à l'écran
            <br />
            gris = rupture · atténué = prix &gt; 48 h
          </small>
        </div>
      )}
      <About open={aboutOpen} onClose={() => setAboutOpen(false)} meta={meta} />
    </div>
  );
}

/** Panneau replié sur ordinateur : préférence d'affichage gardée entre deux visites. */
const FOLDED_KEY = 'fuelmap:panel-folded';

function readFolded(): boolean {
  try {
    return localStorage.getItem(FOLDED_KEY) === '1';
  } catch {
    return false;
  }
}

function saveFolded(folded: boolean): boolean {
  try {
    localStorage.setItem(FOLDED_KEY, folded ? '1' : '0');
  } catch {
    // Stockage indisponible (navigation privée) : le choix vaut pour la session.
  }
  return folded;
}
