# Carte carburants France + Espagne

PWA statique qui affiche les prix des carburants station par station. Les données sont générées par un pipeline Node à partir des flux open data officiels, puis publiées sur GitHub Pages.

> État : phases 0–6 terminées (France + Espagne, carte, popups, liste, PWA, mise à jour automatique sur GitHub Pages). Voir [docs/PLAN.md](docs/PLAN.md).

## Lancer en local

Prérequis : Node.js 22.12 ou plus récent.

```bash
npm install
npm run dev
```

Au premier lancement, les données France sont générées automatiquement (≈ 30 s), puis le site s'ouvre sur http://localhost:5173.

| Commande | Rôle |
|---|---|
| `npm run dev` | serveur de développement (génère les données si absentes) |
| `npm run data` | rafraîchit toutes les données (`-- --country fr`, `-- --fast`) |
| `npm test` | tests (parsing des flux, fuseau horaire, marques, communes, encodage) |
| `npm run build` | vérification des types + build de production dans `dist/` (avec le service worker) |
| `npm run preview` | sert `dist/` comme en production, pour tester l'installation et le hors-ligne |
| `node tools/icons.mjs` | régénère les icônes PNG à partir de `public/icons/icon.svg` |

## Application installable et hors ligne

- **Installer** : sur Android/Chrome, menu ⋮ → « Installer l'application » ; sur iPhone/Safari, Partager → « Sur l'écran d'accueil » ; sur PC (Chrome/Edge), icône d'installation dans la barre d'adresse.
- **Hors ligne** : l'application et les dernières données téléchargées restent consultables (prix, liste, détail des départements déjà ouverts ; fond de carte des zones déjà vues). Le bandeau indique « Hors ligne ».
- **Mises à jour** : une nouvelle version est récupérée au chargement suivant de la page ; les anciens caches sont supprimés automatiquement.
- Le service worker n'est actif que sur le site construit (`npm run build` puis `npm run preview`), pas avec `npm run dev`.

## Mise en ligne sur GitHub Pages (gratuit)

Le site est mis à jour toutes les ~20 minutes par GitHub Actions, sans serveur et sans rien commiter : les données partent directement dans le déploiement Pages.

### 1. Créer le dépôt

1. Sur [github.com/new](https://github.com/new), créez un dépôt **public** (par exemple `fuelmap`) **sans** README, .gitignore ni licence. Les minutes Actions ne sont illimitées que pour un dépôt public.
2. Dans ce dossier, en remplaçant `MON-COMPTE` par votre identifiant GitHub :

```bash
git init -b main
```

```bash
git add -A
```

```bash
git commit -m "Carte des prix carburants"
```

```bash
git remote add origin https://github.com/MON-COMPTE/fuelmap.git
```

```bash
git push -u origin main
```

### 2. Activer Pages

Dans le dépôt : **Settings → Pages → Build and deployment → Source : « GitHub Actions »**. C'est le seul réglage à faire.

### 3. Premier déploiement

Le push lance déjà le workflow **« Mise à jour des prix »** (onglet **Actions**). S'il a démarré avant l'activation de Pages et a échoué, relancez-le : **Actions → Mise à jour des prix → Run workflow**.
Au bout de 2 à 3 minutes, le site est en ligne sur `https://MON-COMPTE.github.io/fuelmap/`. L'URL apparaît aussi dans **Settings → Pages**.

Sur le téléphone, ouvrez cette adresse puis « Installer l'application » (Android) ou Partager → « Sur l'écran d'accueil » (iPhone).

## Fonctionnement du rafraîchissement

| Workflow | Quand | Rôle |
|---|---|---|
| `update.yml` « Mise à jour des prix » | toutes les 20 min (minutes 07, 27, 47), à chaque push sur `main`, ou à la main | tests (sauf runs planifiés), `npm run data`, décision de déploiement, build, déploiement Pages |
| `history.yml` « Historique des prix » | chaque nuit vers 03:41 UTC, ou à la main | reconstruit un an d'historique (France) et complète l'Espagne de 30 jours par nuit, puis lance `update.yml` |
| `keepalive.yml` « Maintien des tâches planifiées » | chaque lundi | empêche GitHub de désactiver les workflows planifiés après 60 jours sans activité |

À chaque run planifié :

1. **Données** : `npm run data` télécharge le flux officiel. Les sources lentes (enseignes, OSM, API Géo) sont gardées en cache Actions et rafraîchies tous les 7 à 30 jours.
2. **Pannes** : en cas de panne, le pipeline essaie la source de secours puis republie **la version actuellement en ligne**. Il ne publie jamais un fichier vide.
3. **Décision** : le site n'est redéployé que si les données ont changé, ou au moins toutes les 3 h.
4. **Échec complet** : si rien n'est publiable, le run échoue et le site garde son dernier déploiement. GitHub vous envoie un e-mail en cas d'échec.

### Limites connues

- **Crons en retard** : les crons GitHub sont souvent retardés de 5 à 30 min, parfois sautés aux heures chargées. Le bouton « Rafraîchir en direct » de l'application complète pour la zone affichée, et le bandeau signale toute donnée de plus d'1 h.
- **Espagne** : le ministère espagnol n'accepte pas les connexions de GitHub. L'application lit donc les prix espagnols directement depuis le navigateur (environ 4 Mo par carburant, valables 30 min).
- **Inactivité** : GitHub désactive les workflows planifiés d'un dépôt public après 60 jours sans activité. `keepalive.yml` les réactive chaque semaine et, si `main` n'a pas bougé depuis 45 jours, pousse un commit vide sur une branche à part `keepalive`. Si malgré tout le site cesse de se mettre à jour : **Actions → Mise à jour des prix → Enable workflow**.
- **Bande passante** : GitHub Pages applique une limite « souple » de 100 Go/mois et un site de 1 Go maximum. Le site entier fait environ 25 Mo avec l'historique et une visite environ 1 Mo ; l'historique d'un département (10 à 110 Ko) n'est chargé qu'à l'ouverture d'une courbe.
- **Fond de carte** : il dépend du service gratuit OpenFreeMap.

### Historique en local

```bash
npm run history -- --country fr
```

### Historique espagnol

À lancer sur un PC (avec `gh` connecté au compte du dépôt), par exemple une fois par semaine. La commande télécharge les jours manquants, envoie le résultat à GitHub et lance la publication :

```bash
npm run history:es
```

La première fois, `npm run history:es -- --days 365` rattrape toute l'année en 25 minutes environ.

construit l'historique français (environ 10 s, 70 Mo téléchargés) après un premier `npm run data`. Sans `--country`, 30 jours espagnols sont aussi ajoutés (environ 2 min).

### Tester les replis

```bash
CARBU_FORCE_FAIL=ods npm run data
```

simule la panne du flux principal (`ods,xml` : panne totale, republication de la dernière version).

## Organisation

| Dossier | Contenu |
|---|---|
| `shared/` | code commun pipeline + front : marques, carburants, fuseau horaire, services, format des fichiers |
| `pipeline/` | téléchargement → validation → enrichissement (marques, communes) → fichiers compacts |
| `src/` | application web (Preact) |
| `tests/` | tests Vitest et extraits réels des flux |
| `.github/workflows/` | mise à jour planifiée + déploiement Pages, maintien des crons |
| `docs/` | [sources de données](docs/SOURCES.md), [plan](docs/PLAN.md) |
| `DECISIONS.md` | choix techniques et leurs raisons |

## Sources et licences

- Prix des carburants en France : Ministère de l'Économie (DGCCRF), Licence Ouverte Etalab 2.0.
- Enseignes : référentiel data.gouv « enrichi par OpenStreetMap » et OpenStreetMap, © contributeurs OpenStreetMap, ODbL.
- Découpage administratif : API Géo (geo.api.gouv.fr), Licence Ouverte.
- Prix des carburants en Espagne : Ministerio para la Transición Ecológica / Ministerio de Industria (API REST « Precios Carburantes », energia.serviciosmin.gob.es), données publiques réutilisables avec mention de la source.
- Fond de carte : OpenFreeMap, © OpenMapTiles, données © contributeurs OpenStreetMap.
