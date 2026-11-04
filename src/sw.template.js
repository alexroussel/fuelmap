// Service worker de l'application. Gabarit : la version et la liste PRECACHE sont injectées au build
// (plugin `serviceWorker` de vite.config.ts). Pas de service worker en développement.
//
// Stratégies (DECISIONS.md D31) :
// - application (HTML, JS, CSS, icônes) : en cache à l'installation ; HTML en network-first pour
//   récupérer chaque nouveau déploiement, fichiers hachés en cache-first ;
// - données (data/*.json) : network-first avec délai max, repli sur la dernière version en cache ;
// - fond de carte OpenFreeMap : stale-while-revalidate, cache plafonné ;
// - API officielle (rafraîchissement en direct) : jamais mise en cache.

const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const APP_CACHE = `app-${VERSION}`;
const DATA_CACHE = 'data-v1';
const TILE_CACHE = 'tiles-v1';
const TILE_MAX_ENTRIES = 800;
const DATA_TIMEOUT_MS = 6000;
// Données préchargées à l'installation pour qu'une première visite suffise à consulter hors ligne.
const WARM_DATA = ['data/meta.json', 'data/fr/stations.json', 'data/fr/zones.json'];

const abs = (path) => new URL(path, self.registration.scope).href;
/** Clé de cache sans paramètres (les données sont demandées sans, la page avec ?zone=…). */
const keyOf = (url) => url.split('?')[0].split('#')[0];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const app = await caches.open(APP_CACHE);
      await app.addAll(PRECACHE.map(abs));
      const data = await caches.open(DATA_CACHE);
      await Promise.all(
        WARM_DATA.map(async (p) => {
          try {
            const res = await fetch(abs(p), { cache: 'no-store' });
            if (res.ok) await data.put(abs(p), res);
          } catch {
            /* hors ligne ou pays absent : sans conséquence */
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('app-') && name !== APP_CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') return event.respondWith(page(req));
    if (url.pathname.includes('/data/')) return event.respondWith(data(req));
    return event.respondWith(asset(req));
  }
  if (url.hostname === 'tiles.openfreemap.org') return event.respondWith(tile(req, event));
  // Tout le reste (API officielle, liens externes) : réseau, sans cache.
});

/** Page : réseau d'abord (nouveau déploiement), sinon la page en cache (hors ligne). */
async function page(req) {
  const cache = await caches.open(APP_CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put(abs('./'), res.clone());
    return res;
  } catch {
    return (await cache.match(abs('./'))) ?? Response.error();
  }
}

/** Données : réseau d'abord avec délai ; au-delà (réseau lent ou absent), dernière copie en cache. */
async function data(req) {
  const cache = await caches.open(DATA_CACHE);
  const key = keyOf(req.url);
  const network = fetch(req).then(async (res) => {
    if (res.ok) await cache.put(key, res.clone());
    return res;
  });
  const cached = await cache.match(key);
  if (!cached) return network;
  network.catch(() => {}); // l'échec éventuel est géré par le repli ci-dessous
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), DATA_TIMEOUT_MS));
  try {
    return (await Promise.race([network, timeout])) ?? cached;
  } catch {
    return cached;
  }
}

/** Fichiers de l'application (noms hachés) : cache d'abord. */
async function asset(req) {
  const cache = await caches.open(APP_CACHE);
  // ignoreVary : les scripts modules sont demandés avec un en-tête Origin et le serveur répond
  // « Vary: Origin » ; sans cette option, la copie préchargée ne correspondrait jamais hors ligne.
  const hit = await cache.match(req, { ignoreSearch: true, ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone());
  return res;
}

/** Fond de carte : copie en cache immédiate si elle existe, mise à jour en arrière-plan. */
async function tile(req, event) {
  const cache = await caches.open(TILE_CACHE);
  const hit = await cache.match(req);
  const update = fetch(req)
    .then(async (res) => {
      if (res.ok) {
        await cache.put(req, res.clone());
        await trim(cache);
      }
      return res;
    })
    .catch(() => hit ?? Response.error());
  if (hit) {
    event.waitUntil(update);
    return hit;
  }
  return update;
}

let trimming = false;
/** Supprime les plus anciennes entrées au-delà du plafond (ordre d'insertion). */
async function trim(cache) {
  if (trimming) return;
  trimming = true;
  try {
    const keys = await cache.keys();
    for (const k of keys.slice(0, Math.max(0, keys.length - TILE_MAX_ENTRIES))) await cache.delete(k);
  } finally {
    trimming = false;
  }
}
