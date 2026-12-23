# Sources de données — exploration du 03/11/2026 (~21 h, heure de Paris)

Toutes les mesures ci-dessous viennent de téléchargements réels faits ce jour-là
(scripts dans `tools/explore/`). Rien n'est supposé à partir de la documentation seule.

## 1. France — prix, disponibilité, horaires

### 1.1 Flux instantané v2 (data.economie.gouv.fr, Opendatasoft) — SOURCE PRINCIPALE

- Export complet : `https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/exports/json`
- Éditeur DGCCRF, **Licence Ouverte v2.0 (Etalab)**.
- **9 822 stations** (France métropolitaine + Corse, pas de DOM), ids uniques.
- Taille : 29 Mo brut, **4,7 Mo en gzip** (le serveur compresse si `Accept-Encoding: gzip`).
- Rafraîchissement côté ODS : `data_processed` à 20:03 UTC pour un téléchargement à 20:16 UTC.
  Comparé au XML officiel du même moment : 30 269 prix identiques, 74 plus récents dans le XML, 25 plus récents dans le JSON. Les deux flux sont donc à jour à quelques minutes près.
- **CORS : `Access-Control-Allow-Origin: *`** (y compris sur le preflight `OPTIONS`) → interrogeable depuis le navigateur.
- Quota : `X-RateLimit-Limit: 50000` requêtes/jour (par IP, anonyme). `Cache-Control: max-age=300`.
- Filtre géographique testé : `exports/json?select=…&where=in_bbox(geom,48.80,2.25,48.90,2.42)` → 78 stations, 1,9 Ko, 0,8 s.
  Le bouton « Rafraîchir en direct » est donc faisable. L'endpoint `records` est plafonné à offset+limit ≤ 10 000, donc on utilise `exports`.

**Schéma réel (champs utiles)**

| Champ | Type réel | Remarque |
|---|---|---|
| `id` | number | ex. `38570003` (= id prix-carburants.gouv.fr) |
| `geom` | `{lon, lat}` décimal | **à utiliser**. `latitude`/`longitude` sont des chaînes ×100 000 (ex. `"4538600"`) |
| `cp`, `adresse`, `ville` | string | `ville` en casse libre (« GENNEVILLIERS » / « Gennevilliers ») |
| `pop` | `"R"` \| `"A"` | route / autoroute |
| `{gazole,sp95,e10,sp98,e85,gplc}_prix` | number \| null | € / L |
| `{…}_maj` | string ISO | ⚠️ **suffixe `+00:00` FAUX** : c'est l'heure locale de Paris (voir ci-dessous) |
| `{…}_rupture_type` | `"temporaire"` \| `"definitive"` \| null | |
| `{…}_rupture_debut` | ISO \| null | même problème de fuseau |
| `carburants_rupture_temporaire` / `_definitive` | string `"SP95;GPLc"` | |
| `carburants_disponibles` / `_indisponibles` | string[] | |
| `horaires_automate_24_24` | `"Oui"` \| `"Non"` | |
| `horaires` | string JSON (XML converti) | `jour[]` avec `@ferme` et `horaire` qui est **soit un objet, soit un tableau** (plusieurs plages) |
| `horaires_jour` | string lisible | ex. `Lundi 08.00-12.00 et 14.00-19.00, …` |
| `services_service` | string[] | 27 valeurs distinctes (liste plus bas) |
| `code_departement`, `departement`, `code_region`, `region` | string | 4 stations sans département → recalculées depuis le CP |

**Le piège du fuseau horaire (vérifié)** : pour la station 58240003, le XML officiel donne `maj="2026-11-03 00:01:00"` (heure locale) et le JSON donne `2026-11-03T00:01:00+00:00`. Au moment du téléchargement (20:16 UTC), le JSON contenait des `maj` à « 20:45+00:00 », donc dans le futur si on les lisait comme de l'UTC. → **Lire les `_maj` comme Europe/Paris en ignorant l'offset.**

**Qualité des données**
- 9 218 stations ont au moins un prix. 1 886 ont tous leurs prix vieux de plus de 48 h, 269 de plus de 30 jours.
- Prix observés : Gazole 1,99–2,90 €, E10 1,88–2,63 €, SP98 1,98–2,88 €, E85 0,55–2,25 €, GPLc 0,83–2,19 €. Il y a des valeurs aberrantes, donc on filtre hors [0,3 ; 4] €/L.
- Nombre de prix par carburant : Gazole 8 849, E10 6 896, SP98 6 747, E85 3 701, SP95 2 690, GPLc 1 484.
- Horaires : 1 290 stations n'en ont aucun. Données souvent incohérentes (`@ferme="1"` avec horaire `01.00-01.00`, jours « ouverts » sans plage). Le filtre « ouvert maintenant » sera donc indicatif, avec 3 états : ouvert / fermé / inconnu.
- Services (fréquence) : Gaz domestique 6065, Automate CB 24/24 5667, Gonflage 5388, Boutique alimentaire 4248, Piste PL 4188, DAB 3923, Boutique non alim. 3557, Carburant additivé 3373, Lavage auto 3348, Toilettes 2653, Lavage manuel 2500, Relais colis 2032, Restauration à emporter 1956, Laverie 1857, Location véhicule 1797, Additifs 1785, Wifi 1402, Réparation 1212, Restauration sur place 1210, **Bornes électriques 1022**, Fioul 876, Pétrole lampant 830, Espace bébé 590, Bar 580, Douches 466, Aire camping-cars 440, GNV 40.

### 1.2 XML roulez-eco — SECOURS

- Instantané : `https://donnees.roulez-eco.fr/opendata/instantane` → zip **0,94 Mo** (XML 12 Mo, ISO-8859-1), 9 822 `pdv`, `Last-Modified` 20:10 UTC.
- ⚠️ **Le XML instantané ne contient plus aucune balise `<rupture>`** (0 occurrence). Le JSON reste donc la source principale pour les ruptures. En secours XML, les ruptures sont prises dans le flux quotidien, avec un jour de retard.
- Pas de CORS sur ce domaine (uniquement utilisable côté pipeline).
- Coordonnées ×100 000, `maj="YYYY-MM-DD HH:MM:SS"` en heure locale.

### 1.3 Flux quotidien et annuel (historique)

- Quotidien : `…/opendata/jour` (ou `/jour/AAAAMMJJ`) → zip 1,1 Mo, XML 14,7 Mo, 9 953 pdv, **contient `<rupture>` (29 055) et `<fermeture>`**.
- Annuel : `…/opendata/annee/2026` (ou `/annee` = année en cours) → zip **31,5 Mo**, XML **357 Mo**, 14 916 pdv, **4,6 M d'enregistrements** de prix, régénéré chaque nuit (Last-Modified 02/11 23:40 UTC). 2025 complet : 31,7 Mo.
- Estimation de l'historique : 306 jours → **2,4 M de points de changement** (prix différent du précédent) sur 35 739 séries station×carburant. Soit environ 12 Mo bruts par an en encodage delta, et de l'ordre de 50 Ko gzip par département. On découpe donc par département, chargé seulement quand on ouvre le graphique.
- Parsing en flux ligne à ligne (le format est une balise par ligne) : environ 1 s pour 357 Mo en Node.

## 2. France — marques / enseignes (absentes des données officielles)

| Source | URL | Licence | Correspondance (sur 9 822 stations) |
|---|---|---|---|
| Référentiel data.gouv « noms et enseignes … enrichi par OSM » (Chiffrex, hebdo, MAJ 01/11/2026) | URL stable : `https://www.data.gouv.fr/api/1/datasets/r/0207ded0-2d19-47af-b1a6-62915ec1b721` (CSV 1,3 Mo) | **ODbL** | **9 681 = 98,6 %** (au moins un nom) |
| OSM Overpass `nwr[amenity=fuel]["ref:FR:prix-carburants"]` | overpass-api.de (84 s, 7 Mo) | ODbL | 9 777 = 99,5 % (élément OSM trouvé), **9 204 = 93,7 % avec tag `brand`** |
| Union (brand OSM OU référentiel) | | | 9 687 = 98,6 % |

- Le référentiel dérive lui-même d'OSM. Les deux sources ne divergent que sur 54 stations, principalement « Indépendante » ↔ « Independent ».
- Colonnes du référentiel : `id_station_officiel, nom_normalise, adresse, ville, code_postal, latitude_osm, longitude_osm, source_enrichissement`.
- `nom_normalise` est soit une **marque** (Intermarché 1616, TotalEnergies 991, Carrefour 987, Total 858, E.Leclerc 616, Avia 576…), soit un **nom propre** de station indépendante (« Garage Delmas »…). Il y a 493 valeurs distinctes.
- OSM fournit en plus `brand:wikidata`, utile pour regrouper les marques (Q154037 = Total/TotalEnergies/Total Access/Total Contact, Q57980752 = Elan, Q2819394 = AS 24).
- **Couverture après normalisation (estimation)** : 93,0 % des stations FR rattachées à une marque connue, le reste va dans « Autres / Indépendants ».

### Groupe TotalEnergies dans les données FR

TotalEnergies 991 · Total 858 · Total Access 384 · Elan 92 · Total Contact 32 · Total Energies 5 · TotalEnergies Access 3+1 · AS 24 4+1 · Total Excellium 2 · variantes isolées (« Total Petrol Access », « Total Avesnes »…) → **≈ 2 376 stations**.
Enseignes du groupe à inclure, en plus de celles demandées : **Total Contact** (format de proximité) et **Total Excellium** (nom de produit utilisé comme nom de station). **Elf** est l'ancienne marque, convertie en Total Access à partir de 2011. Elle n'apparaît plus ici, mais on la prévoit dans la normalisation. Bonjour (boutiques) et TotalEnergies Wash (lavage) ne sont pas des enseignes carburant.

## 3. Espagne — API REST du ministère (MITECO / minetur)

- ⚠️ Adresse d'origine `sedeaplicaciones.minetur.gob.es` hors service depuis le 02/12/2026, remplacée par (D49) :
- `https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/` avec `Accept: application/json`.
- **11 458 stations**, **12,2 Mo, non compressé** (le serveur ignore `Accept-Encoding`), 6 s. IIS.
- **CORS : `Access-Control-Allow-Origin: *`.** Le filtre par province (`…/EstacionesTerrestres/FiltroProvincia/28`, Madrid) pèse 0,94 Mo en 0,65 s, ce qui rend possible un rafraîchissement en direct.
- Enveloppe : `{Fecha: "03/11/2026 21:20:45", ListaEESSPrecio: [...], Nota, ResultadoConsulta}`. ⚠️ `Fecha` est **l'heure de la requête** (heure locale de Madrid), pas un horodatage des prix.
- Nombres au format `"1,839"` (virgule décimale), chaîne vide si absent. Coordonnées `Latitud` / `Longitud (WGS84)` également avec virgule.
- Zones : `IDCCAA` (19 communautés et villes autonomes), `IDProvincia` (52), `IDMunicipio` (3 234 avec station) + libellés. Listes disponibles : `Listados/ComunidadesAutonomas/`, `Listados/Provincias/`, `Listados/Municipios/` (1 Mo).
- Autres champs : `Rótulo` (enseigne libre), `Horario` (ex. `"L-V: 06:00-22:00; S: 07:30-15:30; D: 09:00-15:00"`, `"L-D: 24H"`), `Margen` (D/I/N), `Tipo Venta` (100 % `P`, public, dans ce flux), `Remisión`.
- Historique : `EstacionesTerrestresHist/02-11-2025` → 200, 11 237 stations, 12 Mo, 7 s. On peut donc reconstruire un an, mais il faut **un appel par jour** (environ 4,4 Go une seule fois pour 365 j, puis 12 Mo/jour).

**Carburants (nombre de stations avec prix)** : Gasóleo A 11 240 · Gasolina 95 E5 10 893 · Gasóleo Premium 5 898 · Gasolina 98 E5 5 490 · Adblue 2 941 · Gasóleo B 2 266 (agricole, usage restreint) · Diésel Renovable 1 621 · Gasolina 95 E5 Premium 1 118 · GLP 995 · GNC 101 · Biogas/GNL ~50 · Gasolina Renovable 31 · Biodiesel 29 · **Gasolina 95 E10 : 27** · Gasolina 98 E10 17 · **Bioetanol 1 · Gasolina 95 E85 2** · Hidrógeno 2.
→ En Espagne, les tuiles **E10 et E85 seront quasiment vides**. C'est la réalité du marché, pas un bug.

**Enseignes (`Rótulo`)** : 3 570 valeurs distinctes, très sales : espaces finaux (`"REPSOL "`), raison sociale (`"BP OIL ESPAÑA, S.A.U."`), nom de station (`"BP BENIDORM"`, `"ALCAMPO VIGO"`), numéros (`"Nº 10.935"`). Il faut donc normaliser par préfixe et mot-clé.
Top : REPSOL 2736, MOEVE 593, CEPSA 556, GALP 451, BALLENOIL 421, PLENERGY 397 (= ex-Plenoil), SHELL 338, PETROPRIX 179, PETRONOR 155 (groupe Repsol), CARREFOUR 146, BP 132 (≈ 660 avec variantes), AVIA 97, Q8 80, CAMPSA 56 (groupe Repsol), ALCAMPO 45 (= Auchan)…
Couverture estimée en marques connues : **≈ 65 %** (le reste est réellement composé d'indépendants).
⚠️ **Groupe TotalEnergies en Espagne : 2 stations** (`TOTAL`). AS 24 absent du flux.

## 4. Découpage administratif et fonds de carte

- **API Géo** : `https://geo.api.gouv.fr/communes?fields=nom,code,codesPostaux,centre,codeDepartement,codeRegion,population` → 34 969 communes, 6,2 Mo, CORS OK. Sert au rattachement station → commune (CP + nom normalisé, sinon centre le plus proche) et à l'autocomplétion « Ville ».
- **Contours FR** (Etalab, Licence Ouverte) : `https://etalab-datasets.geo.data.gouv.fr/contours-administratifs/2026/geojson/{departements,regions}-1000m.geojson` (redirection 302 vers OVH S3), 338 Ko pour les départements.
- **Contours ES** : Eurostat GISCO NUTS 2024 (`NUTS_RG_10M_2024_4326_LEVL_3.geojson`, 2,4 Mo pour l'UE). NUTS2 correspond aux communautés autonomes. NUTS3 correspond aux provinces **sauf Baléares et Canaries** (découpées par île), qu'il faudra fusionner (07 = ES53x ; 35 = ES704+705+708 ; 38 = ES703+706+707+709). Licence : © EuroGeographics, attribution obligatoire. Seulement utile en V2 (choroplèthe).
- **Fond de carte** : OpenFreeMap (`https://tiles.openfreemap.org/styles/liberty`), sans clé ni quota annoncé, CORS `*`. Attribution « OpenFreeMap © OpenMapTiles Data from OpenStreetMap », ajoutée automatiquement par MapLibre.

## 5. Hébergement GitHub : contraintes vérifiées ou connues

- Actions : minutes illimitées pour un dépôt public. Cron minimum 5 min. Les déclenchements sont souvent **retardés (5 à 30 min) ou sautés** aux heures pleines.
- **Désactivation des workflows planifiés après 60 jours sans activité** sur un dépôt public (doc GitHub). Ce qui compte comme « activité » n'est pas documenté précisément, d'où une parade double (voir DECISIONS.md).
- Pages : site ≤ 1 Go, bande passante « soft » 100 Go/mois. Notre site complet fait environ 25 Mo, historique compris (davantage quand l'année espagnole sera complète).
- Aucune limite bloquante identifiée, donc **pas besoin de Cloudflare**.

## 6. Synthèse fiabilité

| Source | Fraîcheur | CORS | Risque | Parade |
|---|---|---|---|---|
| FR JSON ODS | ~10 min | ✅ | Panne ODS, quota | Repli XML roulez-eco, puis dernière version publiée |
| FR XML roulez-eco | ~10 min | ❌ | Pas de ruptures | Ruptures prises dans le flux quotidien |
| FR annuel | J-1 | ❌ | Fichier de 357 Mo | Parsing en flux, job quotidien séparé |
| Référentiel marques | hebdo | — | URL de ressource changeante | URL stable `/datasets/r/<id>` + Overpass en complément |
| ES ministère | continue | ✅ | Coupures connues, 12 Mo non compressés | 3 essais avec backoff, timeout 60 s, dernière version publiée |
| ES historique | J-1 | ✅ | 1 appel par jour | Rattrapage unique étalé, puis 1 jour/jour |
