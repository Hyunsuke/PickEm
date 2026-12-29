<p><img src="docs/charte/logo-nostra-clair.svg" alt="NOSTRA" width="280" /></p>

# NOSTRA

> Plateforme de tournois et de pronostics en direct : organisez vos tournois, importez ceux de la communauté depuis start.gg, et faites pronostiquer le public en temps réel.

[![CI](https://github.com/Hyunsuke/PickEm/actions/workflows/ci.yml/badge.svg)](https://github.com/Hyunsuke/PickEm/actions/workflows/ci.yml)

**Démo en ligne** : [nostra.hyunsuke.fr](https://nostra.hyunsuke.fr) · **Documentation** : [`/docs`](docs/)

---

## Sommaire

- [Présentation](#présentation)
- [Captures](#captures)
- [Stack technique](#stack-technique)
- [Structure du dépôt](#structure-du-dépôt)
- [Prérequis](#prérequis)
- [Installation](#installation)
- [Lancement](#lancement)
- [Tournois simulés](#tournois-simulés)
- [Déploiement continu](#déploiement-continu)
- [Tests](#tests)
- [Variables d'environnement](#variables-denvironnement)
- [Documentation](#documentation)
- [Contribuer](#contribuer)
- [Usage de l'IA](#usage-de-lia)
- [Licence](#licence)

---

## Présentation

NOSTRA réunit deux choses :

- **l'organisation de tournois** : jeux vidéo, jeux de plateau, babyfoot, échecs… en élimination simple ou double, poules, ronde suisse ou FFA, avec inscriptions solo ou en équipe, check-in, planning et gestion des litiges ;
- **les pronostics du public** : vainqueurs, scores exacts, arbre complet et questions « Pick'em » (personnage le plus joué, meilleur joueur, oui/non…), résolus automatiquement, avec groupes d'amis privés, classements par saison et badges.

Chaque résultat de match, saisi sur la plateforme ou récupéré depuis [start.gg](https://www.start.gg), fait avancer l'arbre, résout les pronostics et met à jour les classements en temps réel.

| Profil         | Rôle                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Administrateur | Crée les jeux, les tournois, les imports start.gg, les pronostics et Pick'em ; valide les scores et tranche les litiges. |
| Joueur         | S'inscrit en solo ou en équipe, fait son check-in, déclare ses scores.                                                   |
| Spectateur     | Pronostique, répond aux Pick'em, suit les tournois en direct, rejoint des groupes d'amis.                                |

> Aucun jeu d'argent : les pronostics rapportent uniquement des points, des badges et des titres.

## Captures

Tournois de démo générés par le simulateur (données fictives) et tournois importés de start.gg (données publiques).

| Liste des tournois                                         | Arbre en direct (vue graphique, vue liste à côté)   |
| ---------------------------------------------------------- | --------------------------------------------------- |
| ![Liste des tournois](docs/captures/tournois.png)          | ![Arbre d'un tournoi](docs/captures/arbre.png)      |
| **Pick'em résolus** (bonne réponse, taux de réussite)      | **Dashboard en direct** (projetable en plein écran) |
| ![Pick'em résolus](docs/captures/pickem.png)               | ![Dashboard](docs/captures/dashboard.png)           |
| **Administration** : création d'un tournoi                 |                                                     |
| ![Création d'un tournoi](docs/captures/admin-creation.png) |                                                     |

## Stack technique

| Composant                    | Technologie                                                                                            | Statut   |
| ---------------------------- | ------------------------------------------------------------------------------------------------------ | -------- |
| Web                          | [SvelteKit](https://svelte.dev/docs/kit) + TypeScript                                                  | En place |
| API                          | [Express](https://expressjs.com) + TypeScript, validation [zod](https://zod.dev)                       | En place |
| Base de données & temps réel | [Cloud Firestore](https://firebase.google.com/docs/firestore)                                          | En place |
| Authentification             | [Firebase Authentication](https://firebase.google.com/docs/auth)                                       | En place |
| Mobile                       | [React Native](https://reactnative.dev) + TypeScript ([ADR 0003](docs/adr/0003-application-mobile.md)) | À venir  |

Les choix de stack sont justifiés dans les [ADR](docs/adr/README.md).

## Structure du dépôt

```text
PickEm/
├── backend/      # API Express (+ Firebase Admin SDK)
├── frontend/     # Application web SvelteKit
├── docs/         # Documentation utilisateur, technique, connecteurs, ADR, accessibilité, captures
└── README.md
```

## Prérequis

| Outil                              | Version                    | Utilité                              |
| ---------------------------------- | -------------------------- | ------------------------------------ |
| [Node.js](https://nodejs.org)      | 24 ou plus (voir `.nvmrc`) | Web et API                           |
| npm                                | fourni avec Node           | Gestion des dépendances              |
| [Java (JDK)](https://adoptium.net) | 25 ou plus                 | Émulateur Firestore (`npm run demo`) |

Aucun identifiant n'est nécessaire pour lancer la plateforme avec des tournois simulés.

## Installation

Une seule commande :

```bash
git clone https://github.com/Hyunsuke/PickEm.git
cd PickEm
npm run setup
```

`npm run setup` installe les dépendances (racine, `backend/`, `frontend/`), crée les fichiers `.env` à partir des `.env.example` et importe les données de démo si les identifiants de l'équipe sont renseignés. Il peut être relancé sans risque : rien n'est écrasé.

L'installation active aussi le hook **pre-commit** : à chaque commit, les fichiers modifiés sont vérifiés par ESLint, formatés avec Prettier, et tous les tests sont lancés. Si une vérification échoue, le commit est refusé.

## Lancement

### Démo locale, sans identifiants

```bash
npm run demo
```

Cette commande lance les émulateurs Firebase, l'API et le site, puis joue les tournois simulés : une ronde suisse, une double élimination et une FFA terminées, puis un tournoi **en direct** qui commence 2 minutes plus tard. La première fois, elle télécharge environ 400 Mo.

- Site : http://localhost:5173
- Compte administrateur : `admin@demo.invalid` / `nostra-demo`
- `Ctrl+C` arrête tout et efface les données de la démo.

Tout reste sur votre machine : le projet Firebase de l'équipe n'est jamais contacté et **aucun quota n'est consommé**, même si `backend/.env` contient de vrais identifiants. L'import start.gg demande un jeton (`STARTGG_API_TOKEN` dans `backend/.env`).

### Avec le projet Firebase de l'équipe

Demandez à un membre de l'équipe les valeurs de `backend/.env` (compte de service Firebase et jeton start.gg), relancez `npm run setup`, puis dans deux terminaux :

```bash
# 1. API Express — http://localhost:3000
cd backend && npm run dev

# 2. Web — http://localhost:5173
cd frontend && npm run dev
```

Première fois, créer un compte administrateur (ou donner le rôle admin à un compte existant) :

```bash
cd backend && npm run create-admin -- <email> <mot de passe>
```

Se connecter sur http://localhost:5173/connexion avec ce compte : le menu propose **Jeux**, **Gérer les tournois** et **Importer de start.gg**. Les joueurs et spectateurs créent leur compte sur http://localhost:5173/inscription.

Pour un premier tournoi interne : **Jeux** → déclarer un jeu, **Gérer les tournois** → **Créer un tournoi**, inscrire des joueurs (ou importer [`docs/exemples/import-participants.csv`](docs/exemples/import-participants.csv) depuis **Import de fichier**), puis **Lancer le tournoi**.

| Commande (dans `backend/`)              | Effet                                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `npm run create-admin -- <email> <mdp>` | Crée un compte administrateur                                                                                |
| `npm run import-demo`                   | Importe les tournois start.gg de la démo                                                                     |
| `npm run deploy-rules`                  | Déploie les règles de sécurité Firestore (`firestore.rules`). Fait automatiquement à chaque merge sur `main` |

## Tournois simulés

Le simulateur crée des tournois internes avec des joueurs et spectateurs fictifs, et les joue de bout en bout en passant par l'API. Avec l'API lancée (`cd backend && npm run dev`), dans un autre terminal :

```bash
cd backend
npm run simulate                        # un tournoi en accéléré (double élimination, 16 joueurs)
npm run simulate -- --format swiss      # autre format : single_elimination, round_robin, swiss, ffa
npm run simulate -- --team-size 3 --mode both  # équipes de 3, matchs et arbre complet
npm run simulate -- --speed live        # temps réel : début dans 5 min, 60 s pour pronostiquer chaque match, matchs de 1 à 2 min
npm run simulate:demo                   # les 4 tournois de la démo (suisse, double élimination, FFA, équipes de 3)
npm run simulate:load -- --spectators 500  # test de charge (500 au plus sur le quota gratuit)
npm run simulate:clean                  # supprime les tournois de test (--demo, --accounts)
```

Le tournoi apparaît en direct sur http://localhost:5173/tournois. Détails : [docs/technique/simulateur.md](docs/technique/simulateur.md).

## Déploiement continu

À chaque merge sur `main`, une fois le format, les tests et les builds réussis, la CI (job **Deploy Firebase** de [`.github/workflows/ci.yml`](.github/workflows/ci.yml)) met à jour le projet Firebase :

1. déploie les règles de sécurité Firestore (`npm run deploy-rules`) ;
2. réimporte les données de démo (`npm run import-demo`).

Il n'y a donc **jamais** besoin de lancer ces deux commandes à la main après un merge. Ne les lancez pas depuis une branche non mergée : les règles s'appliquent à toute l'équipe.

Le job lit ces **secrets GitHub** (Settings → Secrets and variables → Actions) : `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `STARTGG_API_TOKEN`. S'il en manque un, le job échoue avec le nom du secret. Pour les créer d'un coup depuis un `backend/.env` complet :

```bash
gh secret set -f backend/.env
```

**Plateforme en ligne** : la CI publie aussi, à chaque merge sur `main`, l'image Docker de la plateforme (`ghcr.io/hyunsuke/pickem`). Sur le Mac mini qui héberge la plateforme (port 6100, publiée sur [nostra.hyunsuke.fr](https://nostra.hyunsuke.fr)), Watchtower l'installe automatiquement. Installation et commandes : [deploy/README.md](deploy/README.md).

## Tests

Tous les tests se lancent en une seule commande, depuis la racine, et passent sans connexion (Firebase et start.gg simulés) :

```bash
npm test
```

| Commande                                            | Effet                                                                 |
| --------------------------------------------------- | --------------------------------------------------------------------- |
| `npm test` (racine)                                 | Tests du backend puis du frontend                                     |
| `cd backend && npx vitest run tests/health.test.ts` | Un seul fichier de test                                               |
| `cd backend && npx vitest run tests/tournaments`    | Tests des tournois internes (moteur d'arbres, API, import de fichier) |
| `cd frontend && npm run check`                      | Vérification des types Svelte/TypeScript                              |
| `npm run lint` (racine)                             | Vérifie tout le dépôt avec ESLint                                     |
| `npm run demo -- --audit` (racine)                  | Audit d'accessibilité de toutes les pages, sur la démo locale         |
| `npm run format` (racine)                           | Formate tout le dépôt avec Prettier                                   |

## Variables d'environnement

Copier `.env.example` en `.env` dans chaque dossier concerné. Aucun secret (jeton start.gg, clé de compte de service Firebase…) ne doit être commité.

| Variable                | Où       | Description                                                                                   |
| ----------------------- | -------- | --------------------------------------------------------------------------------------------- |
| `PORT`                  | backend  | Port de l'API (défaut `3000`)                                                                 |
| `FIREBASE_PROJECT_ID`   | backend  | Identifiant du projet Firebase                                                                |
| `FIREBASE_CLIENT_EMAIL` | backend  | E-mail du compte de service (Firebase Admin SDK)                                              |
| `FIREBASE_PRIVATE_KEY`  | backend  | Clé privée du compte de service (Firebase Admin SDK)                                          |
| `PUBLIC_FIREBASE_*`     | frontend | Configuration web Firebase (apiKey, authDomain, projectId…)                                   |
| `STARTGG_API_TOKEN`     | backend  | Jeton de l'API publique start.gg ([créer un jeton](https://start.gg/admin/profile/developer)) |
| `PUBLIC_API_URL`        | frontend | URL de l'API (`http://localhost:3000` en local)                                               |

> **Les variables du frontend (`PUBLIC_*`) ne sont pas des secrets.** Elles sont envoyées au navigateur de chaque visiteur, donc visibles par tous : elles peuvent être commitées, et `frontend/.env.example` contient déjà les valeurs du projet. La sécurité repose sur les règles Firestore et sur les vérifications faites par l'API, pas sur ces clés. Les variables du **backend**, elles, sont secrètes et ne doivent jamais être commitées.

## Documentation

Tout est dans [`/docs`](docs/) :

- **Technique** : [architecture et code réutilisable](docs/technique/architecture.md), [modèle de données](docs/technique/modele-donnees.md), [formats de tournoi et moteur d'arbres](docs/technique/formats.md), [pronostics](docs/technique/pronostics.md), [Pick'em](docs/technique/pickem.md), [temps réel](docs/technique/temps-reel.md), [simulateur](docs/technique/simulateur.md), [tests de charge](docs/technique/tests-de-charge.md), [référence de l'API (OpenAPI)](docs/api/openapi.yaml)
- **Guide du développeur de connecteurs** : [docs/connecteurs/guide.md](docs/connecteurs/guide.md)
- **Utilisateur — administrateur** : [déclarer un jeu](docs/utilisateur/admin/declarer-un-jeu.md), [créer un tournoi et ses étapes](docs/utilisateur/admin/creer-un-tournoi.md), [inscriptions et check-in](docs/utilisateur/admin/inscriptions-et-check-in.md), [matchs, scores et litiges](docs/utilisateur/admin/gerer-les-matchs-et-litiges.md), [importer un fichier](docs/utilisateur/admin/importer-un-fichier.md), [importer un tournoi start.gg](docs/utilisateur/admin/importer-un-tournoi-startgg.md), [créer des Pick'em](docs/utilisateur/admin/creer-des-pickem.md), [configurer les pronostics](docs/utilisateur/admin/configurer-les-pronostics.md), [afficher le dashboard](docs/utilisateur/admin/afficher-le-dashboard.md), [modérer les comptes](docs/utilisateur/admin/moderer-les-comptes.md)
- **Utilisateur — joueur** : [guide du joueur](docs/utilisateur/joueur/guide-du-joueur.md) (inscription, équipe, check-in, score, litige)
- **Utilisateur — spectateur** : [pronostiquer](docs/utilisateur/spectateur/pronostiquer.md), [répondre aux Pick'em](docs/utilisateur/spectateur/repondre-aux-pickem.md), [groupes d'amis et badges](docs/utilisateur/spectateur/groupes-et-badges.md)
- **Accessibilité** : [rapport d'audit](docs/accessibilite/audit.md), déclaration sur la plateforme (page `/accessibilite`)
- **Décisions d'architecture (ADR)** : [docs/adr/](docs/adr/README.md) · **Plateforme en ligne** : [deploy/README.md](deploy/README.md)
- _À venir_ : application mobile

## Contribuer

Voir [`CONTRIBUTING.md`](CONTRIBUTING.md) (stratégie de branches, commits, relecture, versions) et le [code de conduite](CODE_OF_CONDUCT.md). En bref :

1. Choisir ou créer une issue dans le GitHub Project.
2. Créer une branche `<type>/<n°issue>-<description>` depuis `main`.
3. Committer au format [Conventional Commits](https://www.conventionalcommits.org/fr/).
4. Ouvrir une pull request liée à l'issue (`Closes #<n°>`). Elle ne peut être mergée qu'avec la CI verte et l'approbation d'un autre membre.

Les changements de chaque version sont dans le [CHANGELOG](CHANGELOG.md).

## Usage de l'IA

| Outil                   | Usage                                                                                                                                                                                   |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code (Anthropic) | Rédaction du README et des ADR ; code, tests et documentation du connecteur start.gg et de l'import (backend et web)                                                                    |
| Claude (Anthropic)      | Code, tests et documentation des tournois internes : comptes et rôles, jeux, moteur des formats, inscriptions, équipes, check-in, matchs et litiges, import de fichier (backend et web) |
| Claude (Anthropic)      | Visuels : identité NOSTRA (logo, icône, charte graphique) et page d'accueil                                                                                                             |
| Claude (Anthropic)      | Code, tests et documentation du simulateur : comptes fictifs, résultats réalistes, tournois de démo, tests de charge                                                                    |
| Claude (Anthropic)      | Démo locale sur l'émulateur Firebase, configuration d'ESLint, limite de requêtes de l'API, script et rapport d'audit d'accessibilité, relecture et corrections de la page d'accueil     |
| Claude (Anthropic)      | Arbre complet, groupes d'amis, classements par saison, badges, tournois simulés en équipe (backend et web), documentation du temps réel                                                 |

Tout contenu généré est relu, testé et passe par une pull request comme le reste du code. Chaque membre du groupe doit pouvoir expliquer n'importe quelle partie du projet.

## Licence

Tous droits réservés : projet pédagogique, code public pour consultation et évaluation uniquement. Voir [`LICENSE`](LICENSE).
