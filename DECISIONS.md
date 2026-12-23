# Décisions

Chaque entrée indique le choix, la raison, et ce qui permettrait de revenir dessus.
Les faits mesurés sur lesquels elles s'appuient sont dans [docs/SOURCES.md](docs/SOURCES.md).

## D1 — Hébergement : GitHub Pages + GitHub Actions (pas de Cloudflare)
Aucune limite bloquante identifiée : minutes illimitées pour un dépôt public, site < 1 Go, déploiement par artefact (`actions/deploy-pages`), aucune donnée commitée.
Cloudflare Pages n'apporterait rien ici : pas de cron natif sur Pages, il faudrait un Worker en plus.

## D2 — Carte : MapLibre GL JS + OpenFreeMap (style « liberty »)
Rendu WebGL des ~21 000 points en couches `circle`/`symbol`, sans éléments DOM, donc fluide sur mobile. Le clustering natif des sources GeoJSON suffit.
Fond vectoriel sans clé ni quota, attribution automatique. Leaflet avec 21 000 marqueurs DOM est trop lent sur mobile.

## D3 — Front : Vite + TypeScript + Preact (≈ 4 Ko)
Le panneau, la liste et les popups ont assez d'état pour justifier un petit moteur de rendu, mais pas un framework lourd.

## D4 — Pipeline : Node 24 + TypeScript (exécuté via `tsx`), tests Vitest
Même langage que le front, donc **le même module de normalisation des marques et de mapping des carburants** sert au pipeline (génération) et au front (rafraîchissement en direct). Il n'est testé qu'une fois.

## D5 — Horodatages FR : les `*_maj` du JSON sont en heure de Paris malgré le suffixe `+00:00`
Vérifié par comparaison avec le XML (cf. SOURCES §1.1). On ignore l'offset, on interprète en Europe/Paris et on stocke en epoch UTC.
Un test unitaire verrouille ce comportement. Si la DGCCRF corrige un jour l'offset, un garde-fou détecte les `maj` dans le futur et le signale dans les logs.

## D6 — Sources FR : JSON ODS en principal, XML roulez-eco en secours
Le XML instantané ne contient plus de ruptures. En mode secours, les ruptures viennent du flux quotidien de la veille et sont affichées comme telles.

## D7 — Format des données publiées
- `data/meta.json` : heure de génération, heure du flux source par pays, nombre de stations, version du schéma.
- `data/{fr,es}/stations.json` : **toutes** les stations du pays en format colonnes compact (id, lat/lon arrondis à 5 décimales, index de marque, 6 prix des tuiles en millièmes d'euro, `maj` en minutes, bits de rupture, masque des services, zone, commune). Nécessaire pour colorer la carte en mode Pays. **Mesuré pour la France : 997 Ko bruts, 275 Ko gzip.**
- `data/{fr,es}/d/{dep|prov}.json` : le détail (nom propre, adresse, horaires, dates de rupture, carburants hors tuiles), chargé à l'ouverture d'une popup ou au zoom. **Mesuré : 96 fichiers, médiane 4,4 Ko gzip, maximum 11 Ko.**
- `data/{fr,es}/zones.json` : régions, départements et communes ayant une station (5 591 en France), pour l'autocomplétion. **Mesuré : 96 Ko gzip.**
- Le format est décrit et typé dans `shared/schema.ts`, partagé par le pipeline et le front.
- `data/{fr,es}/h/{dep|prov}.json` : historique en points de changement, encodage delta (D48).

## D8 — Ne jamais publier de données vides ou cassées
Chaque source passe une validation : schéma, au moins 80 % du nombre de stations précédent, au moins 70 % des stations avec un prix.
En cas d'échec, après 3 essais avec backoff, on reprend **le fichier actuellement en ligne** (téléchargé depuis l'URL Pages du site) et on le republie tel quel. `meta.json` signale alors l'état « source indisponible, données du JJ/MM HH:MM ».
Si le site n'existe pas encore (premier déploiement), le job échoue proprement et rien n'est publié.

## D9 — Persistance entre runs sans commit : `actions/cache`
L'historique et le référentiel marques (lents à reconstruire) sont stockés dans le cache Actions, avec une clé datée et une restauration par préfixe. Le cache est utilisé toutes les 20 min, donc jamais évincé (éviction après 7 jours sans accès).
Secours : le site en ligne.

## D10 — Planification
- `update.yml` : cron `7,27,47 * * * *`, sur des minutes décalées pour éviter les pics de début d'heure. Également lancé à chaque push sur `main` et à la demande. `concurrency: pages`, sans annulation en cours.
- **Pas de workflow « marques » séparé** (changement par rapport au plan initial) : le référentiel, Overpass et l'API Géo sont rafraîchis par le run normal dès que leur copie en cache dépasse 7 ou 30 jours. C'est un workflow de moins à maintenir.
- `history.yml` (historique, D48) : quotidien vers 03:40 UTC, le flux annuel étant régénéré vers 23:40 UTC. Rattrapage espagnol progressif : 30 jours par nuit.

## D11 — Parade contre la désactivation après 60 jours d'inactivité
GitHub ne documente pas précisément ce qui compte comme « activité ». D'où une double parade :
1. Un job hebdomadaire appelle l'API `PUT /repos/{repo}/actions/workflows/{wf}/enable` pour chaque workflow planifié (permission `actions: write`).
2. Si le dernier commit date de plus de 45 jours, il pousse un commit vide sur une branche orpheline dédiée `keepalive` : `main` ne bouge pas et le dépôt ne grossit pas.

Filet de sécurité côté app : bandeau « données de plus d'1 h ». Le README explique comment réactiver en un clic.

## D12 — Marques : référentiel data.gouv en principal, Overpass en complément non bloquant
Correspondance : 98,6 % pour le référentiel, 93,7 % avec un tag `brand` OSM. Le référentiel a une URL stable (`/datasets/r/<id>`) et se télécharge en 1 s, contre 84 s pour Overpass, qui échoue parfois.
Overpass apporte `brand:wikidata`, qui fiabilise les regroupements. Si Overpass échoue, on garde la version précédente.

## D13 — Normalisation des marques par familles avec sous-marques
Une famille est filtrable en bloc ou par sous-marque. Règles ordonnées appliquées au nom replié (sans accents, majuscules, ponctuation retirée), puis au Q-id wikidata s'il existe.

| Famille | Sous-marques |
|---|---|
| TotalEnergies | TotalEnergies (Total, Total Contact, Total Excellium, Elf), TotalEnergies Access (Total Access), Elan, **AS 24 (sous-catégorie, désactivable)** |
| Intermarché | Intermarché, Intermarché Contact, Netto (même groupement, Les Mousquetaires) |
| Système U | Super U, Hyper U, U Express, Station U, U |
| Carrefour | Carrefour, Market, Contact, Express |
| E.Leclerc | — |
| Auchan | Auchan, **Alcampo (nom d'Auchan en Espagne)** |
| Repsol | Repsol, **Campsa, Petronor (filiales Repsol)** |
| Moeve (ex-Cepsa) | Cepsa, Moeve |
| Plenoil | Plenoil, **Plenergy (nouveau nom)** |
| Marques simples | Esso (+ Esso Express), BP, Shell, Avia (+ Avia Xpress), Eni (+ Agip), Galp, Ballenoil, Petroprix, Dyneff, Q8, Bonàrea, Eroski, Casino, Cora… |
| Autres / Indépendants | tout le reste. Le nom propre de la station reste affiché dans la popup |

## D14 — Carburants espagnols vers les tuiles
Gasóleo A → Gazole · Gasolina 95 E5 → SP95 · Gasolina 95 E10 → E10 · Gasolina 98 E5 → SP98 · **Bioetanol et Gasolina 95 E85 → E85** · Gases licuados del petróleo → GPLc.
Visibles seulement dans la popup : Gasóleo Premium, Gasóleo B (mention « usage agricole/professionnel »), Gasolina 95 E5 Premium, 98 E10, Diésel/Gasolina Renovable, Biodiesel, GNC, GNL, Biogás, Hidrógeno, AdBlue.

## D15 — Échelle de couleur des prix
Relative aux stations visibles et ouvertes au carburant choisi, entre les percentiles 5 et 95 : quelques valeurs aberrantes ne doivent pas écraser l'échelle. Les prix hors de [0,30 ; 4,00] €/L sont ignorés.

## D16 — Communes FR
Rattachement station → commune INSEE via l'API Géo : CP + nom normalisé, sinon centre de commune le plus proche parmi celles du même CP. Le mode « Ville » utilise le code commune, pas le champ `ville` libre.

## D17 — Espagne : horodatage
`Fecha` est l'heure d'extraction, pas l'heure des prix. On l'affiche comme « Flux ministère extrait le JJ/MM HH:MM (heure par prix non communiquée) ». Ruptures : « non communiqué ».

## D18 — Fichiers d'exploration
Les scripts de mesure sont dans `tools/explore/`. Ils ne font pas partie du pipeline : ils servent à re-vérifier les sources.

## D19 — AS 24 inclus par défaut dans le filtre TotalEnergies
La consigne dit « sous-catégorie désactivable » : AS 24 est donc coché par défaut, et décochable seul dans le panneau. Seulement 5 stations en France ; aucune dans le flux espagnol.

## D20 — Communes : cohérence CP / département / distance
Le code postal de la source est parfois faux. Exemple réel : la station 45300010 a le CP 45300 (Loiret) mais se trouve à Parthenay (79).
Un CP est donc ignoré s'il contredit le département de la source, ou si la commune trouvée est à plus de 50 km. On cherche alors par nom dans le département, puis par proximité.
Résultat mesuré : 100 % des stations rattachées, aucune à plus de 18 km du centre de sa commune (5 cas, tous dans Arles, commune de 759 km²).

## D21 — Premier `npm run dev` en mode rapide
Si `public/data/` est absent, `predev` génère les données sans Overpass (≈ 30 s au lieu de ≈ 90 s). Couverture marques : 92,4 % au lieu de 93,4 %.
`npm run data` fait le rafraîchissement complet. Les sources lentes sont mises en cache dans `.cache/` : référentiel et Overpass 7 j, API Géo 30 j.

## D22 — Simulation de pannes
`CARBU_FORCE_FAIL=ods` ou `CARBU_FORCE_FAIL=ods,xml` simule la panne des sources, pour vérifier les replis en local comme en CI. Vérifié le 03/11 :
- secours XML → état `fallback` ;
- panne totale avec publication précédente (locale ou `SITE_URL`) → état `stale`, 96 fichiers republiés ;
- panne totale sans publication → code de sortie 1, rien d'écrit.

## D24 — Carte : clusters affichant le prix minimum
Jusqu'au zoom 8, les stations sont regroupées. Chaque cluster affiche et prend la couleur du **prix le plus bas** qu'il contient (`clusterProperties: min`) : à l'échelle du pays, on voit où chercher.
À partir du zoom 9, chaque station est un point coloré. À partir du zoom 11,5, le prix est écrit sur le marqueur.
L'échelle de couleur (percentiles 5–95, D15) est recalculée à chaque déplacement sur les stations visibles, sans recharger les données (`setPaintProperty`).

## D25 — Affichage des ruptures et des prix anciens
- Rupture temporaire du carburant choisi : marqueur gris marqué « rupture ».
- Rupture définitive : la station ne vend pas ce carburant, elle est masquée.
- Prix de plus de 48 h : marqueur atténué (opacité 45 %).

La source contient de vieilles ruptures « temporaires » (certaines datent de janvier 2026) : elles restent grises, et la popup de la phase 3 donnera leur date de début.

## D26 — Fonds de carte OpenFreeMap
`positron` (clair, sobre, ne concurrence pas les couleurs de prix) et `dark`, choisis selon `prefers-color-scheme` et changés à chaud.
Le worker de MapLibre 6 est un fichier séparé, émis par Vite (`?url` + `setWorkerUrl`). Vérifié en dev et en build de production.

## D27 — Panneau
- **Ordre des marques** : le groupe TotalEnergies en tête, puis les marques par nombre de stations dans la zone, « Autres / Indépendants » en dernier.
- **Sous-enseignes** : les familles à plusieurs enseignes se déplient pour cocher chaque enseigne séparément.
- **Décocher « Toutes les marques »** revient à la sélection par défaut plutôt qu'à une carte vide.
- **Mobile** : feuille en bas de l'écran, qui montre le résumé et les tuiles carburant fermée, et tout le panneau une fois dépliée.

## D28 — Rafraîchissement en direct (France uniquement)
Le bouton « Rafraîchir en direct » interroge depuis le navigateur l'export ODS filtré sur l'emprise visible (`in_bbox`), avec seulement les colonnes de prix et de rupture. Le parseur est le même que celui du pipeline (`pipeline/fr/ods-parse.ts`, sans dépendance Node).
- Plafond de 3 000 stations visibles, sinon il faut zoomer : la requête reste légère et respecte le quota public de 50 000 requêtes/jour/IP.
- Les stations apparues depuis la dernière génération sont ignorées jusqu'au run suivant.
- Mesuré le 04/11 : Isère, 736 stations, 273 prix modifiés depuis la veille, environ 8 s de réponse.

L'Espagne n'aura pas ce bouton : son flux n'a pas d'heure par prix, et une province pèse environ 1 Mo non compressé.

## D29 — Sélection dans l'URL et le localStorage
URL lisible et partageable, par exemple `?zone=dep:38&carburant=e10&marques=toutes`. Les valeurs par défaut sont omises. Au chargement, l'URL prime, sinon on reprend la dernière sélection mémorisée.
**La position « Autour de moi » n'est jamais écrite**, ni dans l'URL ni dans le stockage : c'est une donnée personnelle. Seul le rayon est conservé ; au rechargement, on revient au mode Pays.

## D30 — Popup et liste
- **Popup** : composant Preact rendu dans la popup MapLibre. Le détail du département est chargé à la première ouverture puis gardé en mémoire.
- **« Ouvert / Fermé / Horaires non communiqués »** : calculé à l'heure de Paris, plages après minuit comprises. Indicatif, vu la qualité des horaires (SOURCES §1.1).
- **Itinéraires** : simples liens vers Google Maps, Waze et Apple Plans, avec les coordonnées de la station uniquement.
- **Liste** : tri par prix, ruptures en fin de liste, ou par distance en mode « Autour de moi ». Affichage par pages de 100. Un clic recentre la carte et ouvre la popup.
- **Avertissement « données de plus d'1 h »** : basé sur l'heure du flux source (à défaut, l'heure de récupération).

## D31 — PWA : service worker écrit à la main, généré au build
Pas de dépendance Workbox ni vite-plugin-pwa. Le gabarit est `src/sw.template.js`. Un plugin Vite (`vite.config.ts`) y injecte la liste des fichiers à précharger et une version (empreinte du gabarit et des noms de fichiers hachés). Une nouvelle version vide les anciens caches de l'application.

| Ressource | Stratégie | Cache |
|---|---|---|
| Page HTML | network-first, repli sur la copie en cache | `app-<version>` |
| JS / CSS / worker / icônes | préchargés, cache-first (noms hachés) | `app-<version>` |
| `data/*.json` | network-first avec délai de 6 s, repli sur la dernière copie ; `meta`, `stations` et `zones` FR préchargés à l'installation | `data-v1` |
| Tuiles, style et polices OpenFreeMap | stale-while-revalidate, plafonné à 800 entrées | `tiles-v1` |
| API officielle (rafraîchissement direct) | jamais en cache | — |

Hors ligne, on consulte les dernières données téléchargées, plus le détail des départements déjà ouverts. Le fond de carte n'est disponible que pour les zones déjà affichées.
Vérifié le 04/11 avec le serveur arrêté : l'application et les données de l'Isère s'affichent, popup comprise.

Piège rencontré : les scripts modules sont demandés avec un en-tête `Origin` et le serveur répond `Vary: Origin`. Sans `ignoreVary`, la copie préchargée ne correspond jamais hors ligne.

Pas de service worker en développement (`import.meta.env.PROD`), sinon les modifications seraient masquées par le cache.

## D32 — Icônes et manifeste
Icône dessinée en SVG (`public/icons/icon.svg`), PNG générés une fois par `node tools/icons.mjs` (sharp, dépendance de dev) puis versionnés : 192, 512, maskable 512 et apple-touch 180.
Manifeste en `display: standalone`, `start_url` et `scope` relatifs (`./`), pour fonctionner sous `/<dépôt>/` sur GitHub Pages.

## D33 — MapLibre dans un fichier séparé
`manualChunks` : MapLibre (≈ 290 Ko gzip) ne change qu'à une montée de version, l'application seule pèse 20 Ko gzip. Une mise à jour de l'application ne retélécharge donc pas la carte.

## D34 — Hors ligne et mentions
- Indicateur « Hors ligne » basé sur `navigator.onLine`. Le bouton de rafraîchissement direct est alors masqué.
- La fenêtre « Sources, licences et confidentialité » regroupe :
  - les attributions obligatoires (Licence Ouverte, ODbL, OpenFreeMap) ;
  - la fraîcheur par pays ;
  - l'avertissement « le prix à la pompe fait foi » ;
  - les engagements : pas de cookie, pas de mesure d'audience, position jamais transmise.

## D35 — Déploiement seulement si nécessaire
Après le pipeline, `pipeline/ci/should-deploy.ts` compare `meta.json` à celui du site en ligne : état, heure du flux, nombre de stations, par pays.
- Run planifié sans changement : ni build, ni déploiement.
- Redéploiement forcé au-delà de 3 h, sur un push, un lancement manuel, ou si le site est injoignable.

Cela évite des dizaines de déploiements identiques par jour quand le flux officiel ne bouge pas (la nuit).

## D36 — Cache des sources lentes en CI
`.cache/` est restauré par `actions/cache/restore` (préfixe), et ré-enregistré **seulement si son contenu a changé** (clé = empreinte des fichiers), sans créer une entrée de cache par run.
L'âge d'une copie est lu dans `<fichier>.fetched-at`, et non sur la date du fichier, qu'une restauration peut remettre à l'heure du run (la copie ne serait alors jamais rafraîchie).

## D37 — Actions GitHub
Versions majeures vérifiées le 04/11/2026 : `checkout@v7`, `setup-node@v7`, `cache/restore@v6` et `cache/save@v6`, `configure-pages@v6`, `upload-pages-artifact@v5`, `deploy-pages@v5`.
L'URL du site (`configure-pages` → `base_url`) est passée au pipeline en `SITE_URL` pour la reprise de la dernière version valide.
La syntaxe YAML a été vérifiée localement. Le premier vrai run sur GitHub reste à observer : je n'ai pas pu lancer `actionlint`, refusé car il aurait fallu télécharger un outil externe.

## D38 — Espagne : toutes les marques par défaut (choix utilisateur, 04/11)
Le groupe TotalEnergies n'a que 2 stations dans le flux espagnol. Le filtre par défaut dépend donc du pays : TotalEnergies en France, toutes les marques en Espagne.
- Changer de pays remet le défaut de ce pays.
- Le défaut est omis de l'URL (`?pays=ES` suffit).
- En Espagne, décocher « Toutes les marques » part d'une sélection vide à compléter.

## D39 — Pipeline Espagne
- **Requête** : `EstacionesTerrestres/` avec `Accept: application/json`, 3 essais espacés de 10 s puis 30 s, délai max 120 s. En cas d'échec ou de validation ratée (moins de 9 000 stations, ou moins de 80 % du nombre précédent), republication de la dernière version (état `stale`).
- **Stations ignorées** : celles à vente réservée (`Tipo Venta = R`, aucune le 04/11) et celles sans coordonnées (4).
- **Heures** : pas d'heure par prix. La colonne `time` vaut 0, et le flux n'a qu'une heure d'extraction (`Fecha`, heure de Madrid), affichée dans le bandeau. Aucun « prix ancien » n'est signalé, faute d'information.
- **Ruptures** : non communiquées. La popup l'indique.
- **Horaires** : le champ `Horario` est parsé (`L-V: 06:00-22:00; S-D: …`, plages avec « y », `24H`, heures sur 1 chiffre). Les jours non cités restent inconnus, par exemple `L: 24H`, présent dans 119 stations.
- **Zones** : `IDCCAA` → Comunidad, `IDProvincia` → Provincia (zone des fichiers de détail), `IDMunicipio` → Municipio. Le centre d'un municipio est la moyenne de ses stations. Les noms de communautés et de provinces sont fixés dans `pipeline/es/zones.ts`, les listes officielles étant en majuscules ou sans accents.
- **Carburants sans tuile** : affichés dans la popup (Gasóleo B marqué « usage agricole / professionnel », GNC/GNL/hydrogène en €/kg).
- **Mesuré le 04/11** : 11 467 stations, 11 294 avec prix, 54 fichiers, 3,9 Mo bruts.

## D40 — Marques espagnoles complémentaires
Ajouts : Esclatoil, AN Energéticos, Valcarce, Agla, HAM, GasExpress, Beroil, Meroil, Tamoil, Petrocat et GM Oil, ainsi que Supeco (enseigne discount de Carrefour en Espagne), rattaché à Carrefour.
Couverture : de 65,8 % à 70,5 %. Le reste est surtout composé de vrais indépendants ou de noms génériques (« E.S. … », « Estación de … »), qui restent dans « Autres ».

## D41 — Limites connues de la phase 6
- **« Autour de moi »** ne cherche que dans le pays sélectionné : près de la frontière, il faut changer de pays pour voir l'autre côté. La comparaison frontalière est prévue en V2 (statistiques).
- **Cadrage du mode Pays** : en Espagne, il montre la péninsule et les Baléares, sans les Canaries, accessibles par la recherche (Canarias / Las Palmas / Santa Cruz de Tenerife).

## D42 — Mobile : feuille du bas (correctif du 04/11, retour utilisateur)
Symptôme : sur téléphone, seuls les carburants étaient accessibles, le reste du panneau sortait de l'écran. Deux causes :
1. Rien n'indiquait qu'il fallait toucher la petite barre grise pour déplier la feuille, et la feuille fermée ne défilait pas.
2. Hauteurs en `vh` : sur mobile, elles incluent la zone cachée par la barre d'adresse, et le bas de la feuille passait dessous.

Correctifs :
- **Feuille fermée** : résumé, fraîcheur sur une ligne, carburants et un bouton visible « France · zone · marques ▴ ».
- **Feuille dépliée** : hauteur de `88dvh` (`dvh` = hauteur réellement visible, avec `vh` en repli) et corps défilant (`min-height: 0` sur l'enfant flex, faute de quoi il ne rétrécit pas et ne défile pas).
- **Carte** : `100dvh`.

## D43 — « Autour de moi » : haute précision et affinage
Symptôme : la position semblait déduite de l'adresse IP. La demande était faite en basse précision et acceptait une position en cache de 5 min, ce qui donne une position réseau souvent à plusieurs kilomètres près.
- **Nouvelle demande** : `watchPosition` en haute précision (GPS), sans cache (`maximumAge: 0`).
- **Affinage** : chaque position nettement plus précise (incertitude au moins 30 % plus faible) remplace la précédente. Le suivi s'arrête à 50 m de précision ou au bout de 20 s, ou si l'on quitte le mode.
- **Affichage** : le panneau indique « Position ± 25 m » (ou « affinage… »). Au-delà de 1 km, un message conseille d'activer la localisation précise ou le GPS. La carte montre un point bleu et le cercle d'incertitude.
- **iPhone (retour utilisateur, 23/12)** : le délai de 20 s courait pendant la demande d'autorisation et pouvait finir sans aucun message ; la moindre erreur passagère arrêtait tout. L'affinage se compte désormais à partir de la première position, les erreurs autres qu'un refus sont réessayées (4 essais), une position réseau est demandée en secours après 8 s ou à la première erreur, et un échec affiche toujours un message (60 s au plus). Un refus sur iPhone ou iPad indique les réglages à ouvrir. Non reproduit sur un vrai iPhone.
- **Limite** : sur un ordinateur sans GPS, le navigateur ne peut fournir qu'une position réseau. Le message de précision le rend visible.

## D44 — Toutes les enseignes par défaut, marqueurs avec enseigne et prix dessous (retour utilisateur, 17/12)
**Marques** : le filtre part de « Toutes les marques » en France aussi, ce qui remplace le défaut TotalEnergies de D38. `defaultBrands()` renvoie `'all'` pour les deux pays. Une ancienne sélection mémorisée sans paramètre `marques` (l'ancien défaut) devient donc « toutes ». Un choix explicite, par exemple `marques=total,elan`, est conservé.

**Marqueurs à partir du zoom 11,5** (inspirés de la capture fournie) :
- **Centre** : une pastille de l'enseigne dans un disque blanc.
- **Anneau** : il garde la couleur du prix relatif.
- **Prix** : écrit **sous** le marqueur, en gras foncé avec un halo, ou en clair en mode sombre.
- **Chevauchements** : les prix les moins chers sont prioritaires (`symbol-sort-key`), les autres réapparaissent en zoomant. Les pastilles, elles, s'affichent toujours.
- **Prix anciens** : pastille et prix sont atténués au-delà de 48 h.

**Pastilles plutôt que logos officiels** : les logos sont des marques déposées. Sur Wikimedia Commons, ils sont incomplets, souvent réduits à des logotypes, et l'API limitait les requêtes. `src/map/badges.ts` dessine donc dans un canvas un disque aux couleurs de l'enseigne avec un sigle (TE, E.L, U, ITM…). Les enseignes sans couleur définie ont leurs initiales sur fond gris, « Autres » une pompe.
- **Logos réels** : un PNG dans `src/assets/logos/<id>.png` remplace automatiquement la pastille (voir D45).
- **Chargement** : les images sont créées à la demande par `map.setMissingStyleImageResolver`. MapLibre 6 n'attend plus l'événement `styleimagemissing`, et les symboles restaient vides.

## D45 — Logos d'enseigne réels (demande utilisateur, 17/12)
`tools/logos.mjs` télécharge, recadre et enregistre 38 logos, en PNG 128 px à fond transparent, dans `src/assets/logos/` (versionnés). Les sources et licences sont dans `src/assets/logos/SOURCES.md`, généré par le même script.

**Sources**
- **Icône carrée du site officiel** (apple-touch-icon, icône SVG ou favicon PNG) : TotalEnergies, Carrefour, Auchan/Alcampo, BP, Shell, Eni, Moeve, Galp, Ballenoil, Plenoil, Petroprix, bonÀrea, Eroski, DISA, GasExpress, Beroil, Meroil, HAM.
- **Icône de l'application officielle sur l'App Store** :
  - Intermarché : intermarche.com bloque les robots (vérification DataDome, non contournée) ;
  - Système U : disque « U » de l'application Mon Magasin U, découpé en rond (correctif du 17/12, retour utilisateur).
- **Wikimedia Commons** :
  - en domaine public (logos textuels) : Elan, AS 24, Netto, E.Leclerc, Esso, Avia, Dyneff, Casino, Cora, Vito, Repsol, Petronor, Q8, Esclat, Tamoil ;
  - Campsa en CC BY-SA 4.0.
- **Recadrage** des logos trop larges pour un petit disque, en gardant le symbole : Leclerc, Repsol, Petronor, Casino, AS 24, TotalEnergies sans son texte.

**Exclus**
- L'icône d'esso.fr est le Pégase de Mobil : remplacée par le logo Esso.
- Celle du groupe des Mousquetaires ne représente pas l'enseigne Intermarché.
- La bannière Intermarché du site du groupe est trop large pour un petit disque.

**Sans logo** : AN Energéticos, Valcarce, Agla, Petrocat et GM Oil. Elles gardent la pastille de D44, qui sert aussi pendant le chargement.

**Affichage**
- Disque blanc de 40 px dans un anneau de la couleur du prix, rayon 23 px.
- Logo à 62 % du diamètre en hauteur et jusqu'à 80 % en largeur.

**Cadre légal** : les logos sont des marques de leurs propriétaires, affichés uniquement pour identifier l'enseigne (mention dans la fenêtre « Sources »).

## D46 — Prix en étiquette colorée et mise en avant des moins chères

L'anneau coloré de 3 px autour du logo était trop discret pour comparer les prix.

- **Étiquette de prix** : le prix est écrit en blanc dans une pilule de la couleur de l'échelle
  (vert → ambre → rouge, relative à la vue). La pilule est une image SDF étirée autour du
  texte (`icon-text-fit`) et teintée par `icon-color` : une seule image pour toutes les couleurs.
  Le jaune devient ambre (#e39a0f) pour que le blanc reste lisible.
- **Moins chères de l'écran** (`cheapest`, src/filter.ts) : les 3 stations les moins chères
  visibles, et toutes celles au même prix que la troisième, reçoivent un anneau vert ; celle(s) au prix minimum (ex æquo compris, 5 au plus)
  un badge « ★ Moins cher ». Calculé à chaque déplacement, sans repli sur toute la sélection,
  et seulement une fois les groupes éclatés (zoom > 8).
- **« À l'écran » = visible et pas derrière le panneau** (`hiddenBy`, src/map/viewport.ts) :
  chaque station de l'emprise est projetée à l'écran et écartée si elle tombe sous le panneau
  (ouvert à gauche, replié en haut à gauche, feuille du bas sur mobile). Sert à l'échelle et
  aux moins chères ; recalcul quand le panneau change de taille (ResizeObserver). Un rectangle
  « libre » unique a été essayé puis abandonné : avec le panneau replié, il écartait des
  stations bien visibles à droite du panneau, et l'étoile allait à une station plus chère.
- **Anneaux réservés aux prix verts** : parmi les 3 moins chères, seules celles dans le quart
  bas de l'échelle (`GREEN_SHARE`) ont l'anneau ; un anneau vert sur un prix rouge prêtait à
  confusion. L'étoile reste toujours sur la moins chère.
- Rejeté pour l'instant : halo flou par station (lisible en ensemble, mais se mélange quand
  les stations sont serrées).

## D47 — Panneau repliable sur ordinateur

Comme la feuille du bas sur mobile, le panneau peut se replier sur ordinateur : il ne garde
que le résumé, la fraîcheur, les carburants et le bouton « France · zone · marques ». Même
bouton sur les deux écrans, flèche selon le sens d'ouverture (CSS). Ouvert par défaut sur
ordinateur ; le choix est gardé dans `localStorage` (`fuelmap:panel-folded`, simple préférence
d'affichage, aucune donnée personnelle). L'état mobile reste séparé (fermé à chaque visite).

## D48 — Historique des prix sur un an

Section « Historique des prix » dans la popup d'une station : courbe du carburant choisi sur
30 jours, 3 mois ou 1 an, minimum, moyenne (pondérée par la durée de chaque prix), maximum, et
écart du prix actuel à la moyenne. Le fichier du département n'est chargé qu'à l'ouverture.

- **France** : reconstruit entièrement chaque nuit depuis les fichiers annuels officiels
  (2 × 35 Mo, environ 10 s), donc aucun état à conserver. Le XML est lu au fil de l'eau (≈ 400 Mo
  décompressés). Dernier prix de chaque jour, en points de changement. **Mesuré : 96 fichiers,
  14 Mo bruts, 10 à 111 Ko gzip.** Contrôle : aucun écart inexpliqué avec les prix courants.
- **Espagne** : un fichier de 12 Mo par jour d'historique, sans fichier annuel. 30 jours par nuit
  (3 téléchargements à la fois), d'abord jusqu'à hier puis vers le passé : un an est couvert en
  deux semaines environ. Au premier échec la nuit s'arrête, la période reste d'un seul tenant.
- **Circulation** : `history.yml` écrit `.history/` (même arborescence que le site) dans le cache
  Actions, puis lance `update.yml`, qui le restaure et le recopie dans le site à chaque run. Cache
  perdu : reprise depuis le site en ligne.
- **Limites** : l'historique s'arrête la veille, le prix courant donne le point du jour. Les
  ruptures ne sont pas représentées : le dernier prix connu est prolongé.
- La carte se décale pour garder visible une popup qui grandit (`panToShow`) ; sur mobile, la
  popup défile et masque la légende et le zoom.

## D49 — Nouvelle adresse du service espagnol

`sedeaplicaciones.minetur.gob.es` répond 503 en continu depuis le 2 décembre 2026 : les prix
espagnols étaient figés à cette date. Le même service (mêmes chemins, même format, historique
compris) répond sur `energia.serviciosmin.gob.es`, utilisé désormais.

**Injoignable depuis GitHub** : constaté le 23/12/2026, cette adresse répond depuis un poste en France
mais pas depuis les serveurs de GitHub Actions (délai de connexion dépassé à chaque essai, sur
deux workflows). Contourné par D51.

## D50 — Stations superposées : la moins chère devant

Chaque station (anneau, logo, prix) est dessinée comme **une seule image** (`drawMarker`), et les
images sont empilées par prix (`symbol-sort-key` = −prix) : la moins chère devant, les ruptures
derrière. Avant, tous les prix passaient devant tous les logos. Une couche image + texte triée ne
suffit pas : MapLibre dessine toutes les images d'une couche, puis tous ses textes.

- L'image dépend de l'enseigne, d'une nuance parmi 17 et du prix ; elle est créée à la demande
  (1 200 gardées au plus). La mise en page n'est refaite que si l'échelle bouge d'un demi-centime.
- Tous les prix sont affichés, même recouverts ; avant, une étiquette en collision disparaissait.
- Les moins chères de la vue sont redessinées avec leur anneau au-dessus de toutes les autres.
- Prix de plus de 48 h : voile gris opaque au lieu de la transparence, qui laissait voir derrière.
- Un clic sur des stations superposées ouvre la moins chère.

## D51 — Espagne : prix lus par le navigateur, historique envoyé d'un PC

Le ministère accepte les appels d'un navigateur (`Access-Control-Allow-Origin: *`) mais pas les
connexions de GitHub Actions (D49). Quand les prix espagnols publiés ont plus d'une heure, l'app les
lit donc elle-même. Si GitHub retrouve l'accès, cette lecture automatique s'arrête d'elle-même.

- Le fichier complet fait 12 Mo, non compressés : trop pour un téléphone. On lit le **carburant
  choisi pour tout le pays** (4,3 Mo pour le gazole, environ 4 s), puis les **provinces affichées**
  (0,1 à 1 Mo, tous carburants) si la vue en compte 6 au plus. Une sélection de 6 provinces ou
  moins se contente des provinces. Une lecture vaut 30 min ; nouvel essai 2 min après un échec.
- Économiseur de données du navigateur : pas de lecture nationale automatique.
- L'heure du relevé est recopiée sur chaque prix : un prix pas encore relu est affiché comme ancien,
  et le bandeau donne l'heure du plus ancien prix affiché.
- Réponse avec moins de la moitié des stations attendues : refusée. Stations ouvertes depuis la
  dernière publication : absentes (elles viennent du fichier publié).
- **Historique** : `npm run history:es` le construit sur un PC et l'envoie en pièce jointe de la
  release `historique-es` ; `history.yml` prend le plus à jour entre ce fichier et son cache.
  Un jour prend environ 4 s, l'année entière environ 25 min (`-- --days 365`).

## D52 — Calculateur de plein

Section « Mon plein » du panneau : un volume (coût) ou un montant (litres), 50 L par défaut, gardé
dans `localStorage`, jamais dans l'URL. Résultat au prix le plus bas, au prix moyen, et l'écart.
Repris dans la popup (carburant choisi, écart avec la moyenne) et sur chaque ligne de la liste.

- La **moyenne** est celle de la sélection (zone, marques, carburant), nommée à côté du résultat ;
  pas celle de l'écran, qui changerait à chaque déplacement.
- Le trajet jusqu'à la station est compté à part (D55).

## D53 — Filtres avancés

Pastilles dans le panneau : ouvert maintenant, 24 h/24, autoroute ou hors autoroute, et 9 services.
« Ouvert maintenant » et « 24 h/24 » tiennent sur une ligne, les autres se déplient avec « Plus », qui
indique combien sont actifs. Tous les filtres actifs doivent être satisfaits. Ils sont dans l'URL (`filtres=ouvert,lavage`).

- **Horaires dans le fichier principal** : `schedules` liste les semaines distinctes (1 691 en
  France pour 4 305 stations, environ 14 Ko gzip) et `hours` donne l'index de chaque station. Une
  republication d'un fichier plus ancien les reprend des fichiers de détail.
- **« Ouvert maintenant » = on peut y faire le plein** : horaires en cours ou automate 24/24. Sans
  horaires ni automate, la station est masquée et leur nombre est affiché. Réévalué toutes les 5 min.
- **24 h/24 et automate CB** : un seul filtre, les deux champs du flux français désignent presque
  les mêmes stations (5 928 et 5 975). Espagne : horaires 24 h sur les 7 jours.
- **Services regroupés** : lavage auto ou manuel, boutique alimentaire ou non, restauration sur
  place ou à emporter.
- **Espagne** : ni services ni autoroutes dans le flux, filtres masqués et ignorés. Canaries : une
  heure de moins, aussi dans la popup.
- Un lien partagé sans `filtres` n'applique pas les filtres mémorisés sur l'appareil.

## D54 — Statistiques

Troisième affichage, « Stats », à côté de Carte et Liste, pour le carburant choisi et tout le pays :
carte du prix moyen par département ou province, comparaison à la frontière, tendance nationale et
classement. Marques et filtres s'appliquent à la carte et au classement.

- **Carte en SVG** plutôt qu'une couche MapLibre : elle s'affiche dans la page avec le reste, y compris
  sur mobile. Mêmes couleurs que les stations (percentiles 5–95 des moyennes). Encarts : petite
  couronne et Canaries.
- **Contours** : Natural Earth, domaine public, un seul fichier pour les deux pays, au centième de
  degré (`tools/outlines.mjs`, 34 Ko gzip, chargé à l'ouverture des statistiques).
- **Tendance** : `trend.json`, moyenne par jour tirée de l'historique à chaque publication. Seules
  les stations qui vendent aujourd'hui le carburant comptent ; un jour où moins de 80 % d'entre
  elles ont un prix connu est laissé vide.
- **Frontière** : stations à moins de 30 km de l'autre pays (distance aux contours des provinces ou
  départements voisins), toutes marques. Les prix espagnols des 5 provinces sont relus en direct si
  besoin (D51). Le trajet n'est pas compté.

## D55 — Rentabilité du détour

En mode « Autour de moi », « Mon plein » donne la station la plus avantageuse une fois compté le
carburant pour y aller, comparée à la plus proche. Repris dans la popup, et en tri « Trajet compris »
dans la liste. Consommation (6,5 L/100 km par défaut) et aller / aller-retour gardés sur l'appareil.

- **Distance estimée** par défaut : vol d'oiseau × 1,3, sans envoyer la position. L'écran affiche « ≈ ».
  La distance par la route se demande d'un clic (D56).
- **Carburant du trajet au prix de la station**, puisqu'on l'y rachète. Volume : il s'ajoute au
  coût ; montant : il se retire des litres.
- **Aller seul par défaut**, comme dans la demande de départ ; l'aller-retour est à un clic.
- **Comparé à la plus proche ayant un prix** dans la sélection (rayon, marques, filtres), ruptures exclues.
- Péages, temps et usure ne sont pas comptés.

## D56 — Distances par la route, sur demande

Le bouton « Calculer par la route » remplace l'estimation de D55 par les distances et durées du
serveur OSRM de FOSSGIS (gratuit, sans clé, France et Espagne, toutes les stations en une demande).

- **Seulement au clic** : le service reçoit la position et journalise les demandes. Le bouton le dit,
  la position est arrondie à 3 décimales (environ 100 m), rien n'est gardé en cache ni enregistré.
  Les stations demandées sont choisies autour du point arrondi et triées par identifiant : leur
  liste ou leur ordre révéleraient sinon la position exacte.
- **99 stations au plus** par demande ; au-delà, les 40 plus proches et les 59 moins chères. Une
  station sans trajet connu garde son estimation (« ≈ ») et ne peut pas être « la plus rentable ».
- **Réutilisé** tant qu'on reste à moins de 200 m et que toutes les stations sont connues ; sinon
  retour à l'estimation, avec le bouton. En cas de panne, l'estimation reste affichée.
- **Aller-retour** = deux fois l'aller. Durées sans trafic.
- **Mesure (4 villes, 50 L)** : même station conseillée que l'estimation à Grenoble, Brest et Mende ;
  0,36 € d'écart au plus à Toulouse. L'écart avec « la plus proche » peut en revanche beaucoup changer.
- **Conditions de FOSSGIS** : une demande par seconde, usage modéré, mention d'OpenStreetMap et lien
  « corriger la carte » (faits) ; un e-mail de contact visible sur le site (**manquant** : publié sans, choix utilisateur du 23/12).

## D57 — Alertes de prix par ntfy

À chaque mise à jour, `pipeline/alerts` compare les prix encore en ligne et les nouveaux, puis envoie
une notification ntfy.sh. Une alerte : un carburant, un prix maximal, une commune et un rayon (les
favoris, prévus au départ, ont été abandonnés).

- **Déclenchement** : le meilleur prix du rayon passe sous le seuil, ou y baisse encore d'au moins un
  centime. Aucun état à conserver : le site en ligne sert de point de comparaison.
- **Configuration dans le secret `ALERTES`**, et non dans un fichier du dépôt comme prévu : le dépôt est
  public, le fichier montrerait les lieux surveillés et le sujet. `alertes.txt` reste sur le PC, ignoré
  par Git ; `npm run alertes -- --publier` l'envoie. Les journaux, publics, ne citent que des numéros de ligne.
- **Sujet** : aléatoire (96 bits), 16 caractères au moins. Qui le connaît lit et envoie des messages.
- **Prix ignorés** : ruptures et prix de plus de 15 jours (un oubli masquerait les vraies baisses).
- **France seulement** : GitHub n'accède pas au ministère espagnol (D51).
- **Limite ntfy.sh** : 250 messages par jour et par adresse IP, or GitHub partage les siennes. 4 essais,
  puis l'alerte est perdue ; un `jeton = tk_…` de compte ntfy gratuit donne un quota personnel.
- **Délai réel** : le cron de 20 min n'est lancé par GitHub que toutes les 7 h (médiane sur 7 semaines, de 3 à 26 h) ; D58 y remédie.

## D58 — Relance automatique des mises à jour

Mesure sur 7 semaines : 7 h (médiane) entre deux passages du cron de 20 min, 26 h au pire. `relance.yml`
attend 20 min, lance `update.yml`, puis se relance.

- **Pause par l'environnement `pause`** (`wait_timer`) : gratuite sur un dépôt public et sans machine
  occupée. `deployment: false` évite de remplir l'historique des déploiements.
- **Pas de service externe** (cron-job.org, Cloudflare) : il faudrait lui confier une clé GitHub.
  C'est le repli si la chaîne se révèle irrégulière.
- **Garde-fous** : une seule chaîne à la fois ; arrêt si la pause n'a pas eu lieu ; redémarrage par
  cron ; pas de lancement quand une mise à jour est déjà en cours ou en attente.
- **`auto=true`** : traité comme un passage planifié, sans tests et publié seulement si les prix ont changé (D35).

## D23 — Versions
Node ≥ 22.12 (testé en 24.15), TypeScript 7.0, Vite 8.3, Preact 11.1, Vitest 5.1, MapLibre GL 6.16, fflate (dézippage du XML).
