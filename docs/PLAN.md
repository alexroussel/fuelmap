# Plan par phases

Chaque phase se termine par quelque chose qui tourne (`npm run dev` / `npm test`) et un point d'étape avec toi.

État au 04/11/2026 : phases 0 à 6 terminées ; site en ligne sur https://alexroussel.github.io/fuelmap/.

| # | Phase | Livrable vérifiable |
|---|---|---|
| 0 | Socle | Vite + TS + Preact + Vitest, `npm run dev`, structure `pipeline/` `src/` `shared/` |
| 1 | Pipeline FR | `npm run data` : ODS JSON (secours XML) → validation → marques (référentiel + Overpass) → communes API Géo → `public/data/…` + `meta.json`. Tests : parsing, fuseau, normalisation des marques |
| 2 | Carte + panneau | MapLibre/OpenFreeMap, tuiles carburant, pays, mode de zone + autocomplétion, filtre marques (toutes par défaut depuis D44), couleurs relatives, prix au zoom, grisé si rupture |
| 3 | Popups + liste | Popup complète (tous prix + « il y a 2 h — 03/11 19:12 », ruptures, horaires, services, itinéraires), alerte > 48 h, liste triée min/moy/max, « Autour de moi », URL + localStorage, bandeau fraîcheur, bouton « Rafraîchir en direct » |
| 4 | PWA | manifest, service worker (app en cache, données network-first, hors-ligne), mode sombre, mentions/licences |
| 5 | GitHub Actions + Pages | `update.yml` / `brands.yml` / keepalive, cache, last-known-good, déploiement conditionnel. README pas à pas |
| 6 | Espagne | pipeline ES (retries, validation), mapping carburants (tests), zones CCAA/Provincia/Municipio, libellés adaptés |
| 7+ | V2, une par une | ~~favoris~~ (essayé puis abandonné : pas utile) → ~~calculateur~~ (fait, D52) → ~~filtres avancés~~ (fait, D53) → ~~historique (`history.yml`)~~ (fait, D48) → ~~rentabilité du détour~~ (fait, D55 et D56) → ~~statistiques/choroplèthe~~ (fait, D54) → ~~alertes ntfy~~ (fait, D57) → trajet |
