import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { About } from './About';
import { paths, type CountryCode, type CountryMeta, type Meta, type ZonesFile } from '../shared/schema';
import { loadJson, loadMeta, loadStations, type StationTable } from './data';
import { bounds, filterStations, priceStats, zonePredicate, type PriceStats } from './filter';
import { readFill, saveFill, zoneLabel, type Fill } from './fill';
import { detours, readTrip, saveTrip, type Trip } from './detour';
import { ROUND_MARGIN_KM, loadRoads, roadsFor, roundPoint, routeCandidates, type Roads } from './route';
import { euro, int } from './format';
import { locateBest } from './geo';
import { ListView } from './list/ListView';
import { LIVE_MAX_STATIONS, countInBounds, liveRefreshFr } from './live';
import { ES_RETRY_MS, ES_TTL_MS, esUnits, loadUnit, oldestPrice, stampTimes, type EsUnit } from './live-es';
import { MapView } from './map/MapView';
import { RAMP_CSS } from './map/layers';
import { Freshness, STALE_DATA_MS, type LiveState } from './panel/Freshness';
import { Panel } from './panel/Panel';
import { StationPopup } from './popup/StationPopup';
import { activeCount } from './advanced';
import { FRONTIER } from './stats/compute';
import { StatsView } from './stats/StatsView';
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


const OTHER: Record<CountryCode, CountryCode> = { FR: 'ES', ES: 'FR' };

const isStale = (m: CountryMeta | undefined) => !!m && Date.now() - Date.parse(m.sourceAt ?? m.fetchedAt) > STALE_DATA_MS;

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
  const [fill, setFill] = useState<Fill>(readFill);
  useEffect(() => saveFill(fill), [fill]);
  const [trip, setTrip] = useState<Trip>(readTrip);
  useEffect(() => saveTrip(trip), [trip]);
  const [roadData, setRoadData] = useState<Roads | null>(null);
  const [roadState, setRoadState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const [view, setView] = useState<'map' | 'list' | 'stats'>('map');
  const [focus, setFocus] = useState<{ i: number } | null>(null);
  const [live, setLive] = useState<LiveState | null>(null);
  const [liveEs, setLiveEs] = useState<LiveState | null>(null);
  /** Espagne : prochaine lecture automatique permise, par unité (D51). */
  const esNext = useRef(new Map<EsUnit, number>());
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
    // Les statistiques comparent les deux pays à la frontière.
    const c = data[sel.country] ? OTHER[sel.country] : sel.country;
    if (!meta?.countries[c] || data[c] || (c !== sel.country && view !== 'stats')) return;
    Promise.all([loadStations(c), loadJson<ZonesFile>(paths.zones(c))])
      .then(([table, zones]) => {
        const m = meta.countries[c]!;
        if (c === 'ES') stampTimes(table, Date.parse(m.sourceAt ?? m.fetchedAt));
        setData((d) => ({ ...d, [c]: { table, zones } }));
      })
      .catch((e: unknown) => c === sel.country && setError(e instanceof Error ? e.message : String(e)));
  }, [meta, sel.country, view, data]);

  const current = data[sel.country];
  const fuelIndex = current ? current.table.fuels.indexOf(sel.fuel) : 0;
  // « Ouvert maintenant » : réévalué toutes les 5 minutes.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!sel.filters.open) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 5 * 60e3);
    return () => clearInterval(timer);
  }, [sel.filters.open]);
  const filtered = useMemo(() => (current ? filterStations(current.table, current.zones, sel, now) : null), [current, sel, now]);
  // Statistiques : le pays entier, avec les marques et filtres choisis.
  const national = useMemo(
    () => (current && view === 'stats' ? filterStations(current.table, current.zones, { ...sel, mode: 'country', zone: null }, now).indices : null),
    [current, sel, now, view],
  );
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

  // Coût trajet compris (D55), seulement quand la position est connue.
  const near = sel.mode === 'near' ? sel.near : null;
  const candidates = useMemo(() => {
    if (!current || !near) return [];
    const from = roundPoint(near);
    const around = filterStations(current.table, current.zones, { ...sel, near: from, radiusKm: sel.radiusKm + ROUND_MARGIN_KM }, now);
    return routeCandidates(current.table, fuelIndex, around.indices, from);
  }, [current, sel, now, fuelIndex, near]);
  const roads = current && near ? roadsFor(roadData, current.table, near, candidates) : null;
  const trips = useMemo(
    () => (current && filtered && near ? detours(current.table, fuelIndex, filtered.indices, near, fill, trip, roads) : null),
    [current, filtered, fuelIndex, near, fill, trip, roads],
  );
  // Distances par la route (D56) : seulement au clic, jamais enregistrées.
  const runRoad = () => {
    if (!current || !near || !candidates.length || roadState.busy) return;
    setRoadState({ busy: true, error: null });
    loadRoads(current.table, near, candidates)
      .then((r) => {
        // Au même endroit, garde les trajets déjà calculés (autre carburant, autre rayon).
        setRoadData((old) => (old && roadsFor(old, current.table, near, candidates.filter((i) => old.legs.has(current.table.id[i]!))) ? { ...r, from: old.from, legs: new Map([...old.legs, ...r.legs]) } : r));
        setRoadState({ busy: false, error: null });
      })
      .catch((e: unknown) => setRoadState({ busy: false, error: e instanceof Error ? e.message : String(e) }));
  };

  // Plein affiché dans la popup : nouvel objet quand la saisie, la moyenne ou la zone change.
  // En-tête et calculateur du panneau : même périmètre que la vue affichée.
  const panelStats = useMemo(() => (current && national ? priceStats(current.table, fuelIndex, national) : stats), [current, national, fuelIndex, stats]);
  const plein = useMemo(() => (current ? { fill, avg: stats?.avg ?? null, zone: zoneLabel(sel, current.zones), detours: trips } : null), [fill, stats, sel, current?.zones, trips]);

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

  // Espagne : lecture directe auprès du ministère. Les colonnes du tableau sont modifiées sur place,
  // la copie de l'objet déclenche le rendu.
  const runSpain = async (units: EsUnit[]) => {
    const table = data.ES?.table;
    if (!table || !units.length) return;
    for (const u of units) esNext.current.set(u, Infinity); // en cours
    setLiveEs({ at: null, fetched: 0, changed: 0, busy: true, error: null });
    let changed = 0;
    let error: string | null = null;
    const queue = [...units];
    const worker = async () => {
      for (let u = queue.shift(); u; u = queue.shift()) {
        try {
          changed += await loadUnit(table, u);
          esNext.current.set(u, Date.now() + ES_TTL_MS);
          setData((d) => ({ ...d, ES: { ...d.ES!, table: { ...table } } }));
        } catch (e) {
          error = `échec : ${e instanceof Error ? e.message : e}`;
          esNext.current.set(u, Date.now() + ES_RETRY_MS);
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    // Une autre lecture peut avoir commencé entre-temps : c'est elle qui terminera l'affichage.
    const busy = [...esNext.current.values()].includes(Infinity);
    setLiveEs({ at: error ? null : Date.now(), fetched: 0, changed, busy, error });
  };

  // Automatique quand les prix publiés ont plus d'une heure ; pas de lecture nationale en mode
  // « économiseur de données » (le bouton reste disponible).
  const esStale = isStale(meta?.countries.ES);
  useEffect(() => {
    const es = data.ES?.table;
    if ((sel.country !== 'ES' && view !== 'stats') || !esStale || !es || !viewBounds || !online) return;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ?? false;
    const timer = setTimeout(() => {
      const units = new Set<EsUnit>();
      if (sel.country === 'ES' && filtered) for (const u of esUnits(es, national ?? filtered.indices, sel.fuel, viewBounds, saveData)) units.add(u);
      // Provinces de la frontière, si le pays entier n'est pas déjà demandé.
      if (view === 'stats' && !units.has(`fuel:${sel.fuel}`)) for (const z of FRONTIER.ES) units.add(`prov:${z}`);
      void runSpain([...units].filter((u) => (esNext.current.get(u) ?? 0) <= Date.now()));
    }, 500);
    return () => clearTimeout(timer);
  }, [esStale, sel.country, sel.fuel, data.ES, filtered, national, viewBounds, online, view]);
  // Frontière : attendre que les provinces concernées soient relues.
  const borderReady = useMemo(() => {
    const t = data.ES?.table;
    if (!t || !esStale) return !!t;
    const zones = new Set(FRONTIER.ES.map((z) => t.zones.indexOf(z)));
    const near = Array.from({ length: t.n }, (_, i) => i).filter((i) => zones.has(t.zone[i]!));
    const at = oldestPrice(t, t.fuels.indexOf(sel.fuel), near);
    return at === null || Date.now() - at <= 48 * 3600e3;
  }, [data.ES, esStale, sel.fuel]);

  const refreshSpain = () => {
    if (!current || !filtered || !viewBounds) return;
    void runSpain(esUnits(current.table, national ?? filtered.indices, sel.fuel, viewBounds).filter((u) => esNext.current.get(u) !== Infinity));
  };
  const asOf = useMemo(() => (current && filtered && sel.country === 'ES' ? oldestPrice(current.table, fuelIndex, national ?? filtered.indices) : null), [current, filtered, national, fuelIndex]);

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
        renderPopup={(i) => <StationPopup table={current.table} zones={current.zones} i={i} fuel={sel.fuel} plein={plein} />}
        popupData={plein}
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
          fill={fill}
          near={near}
          detours={trips}
          onPick={pick}
        />
      )}
      {view === 'stats' && national && (
        <StatsView
          key={sel.country}
          table={current.table}
          zones={current.zones}
          indices={national}
          fuel={sel.fuel}
          fill={fill}
          filtered={sel.brands !== 'all' || activeCount(sel.filters, sel.country) > 0}
          tables={{ FR: data.FR?.table, ES: data.ES?.table }}
          borderReady={borderReady}
          onOpenZone={(zone) => {
            update({ mode: 'dep', zone });
            setView('map');
          }}
        />
      )}
      <Panel
        sel={sel}
        update={update}
        meta={meta}
        table={current.table}
        zones={current.zones}
        brandCounts={filtered.brandCounts}
        unknownHours={filtered.unknownHours}
        stats={panelStats}
        shown={(national ?? filtered.indices).length}
        fill={fill}
        onFill={setFill}
        trip={trip}
        onTrip={setTrip}
        detours={trips}
        onPick={pick}
        road={{ ...roadState, run: runRoad }}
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
              live={sel.country === 'ES' ? liveEs : live}
              asOf={asOf}
              onLive={sel.country === 'ES' ? refreshSpain : runLive}
              liveBlocked={sel.country === 'ES' ? null : liveBlocked}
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
