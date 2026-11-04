# Scripts d'exploration (03/11/2026)

Scripts jetables qui ont servi à produire les mesures de `docs/SOURCES.md`.
Ils lisent des fichiers téléchargés au préalable (chemins passés en argument) :

| Script | Entrée(s) | Mesure |
|---|---|---|
| `fr_inspect.js`, `fr_inspect2.js` | export JSON ODS | schéma, ruptures, fraîcheur, horaires, services |
| `cmp.js` | XML instantané + export JSON | écart de fraîcheur, preuve du fuseau horaire |
| `hist_est.js` | XML annuel décompressé | volume de l'historique (points de changement) |
| `brand_match.js`, `osm_match.js` | référentiel CSV, Overpass JSON, export JSON | taux de correspondance des marques |
| `brand_cov.js` | sorties des deux précédents + rótulos ES | couverture des marques connues |
| `es_inspect.js` | `EstacionesTerrestres/` JSON | schéma ES, carburants, enseignes |
