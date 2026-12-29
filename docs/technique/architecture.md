# Architecture

Ce document décrit comment le code est organisé et **ce qui existe déjà et peut être réutilisé**. Avant d'écrire une fonction, vérifie ici qu'elle n'existe pas. Quand tu ajoutes quelque chose de réutilisable, ajoute-le dans le tableau « Code réutilisable ». Le modèle de données est dans [modele-donnees.md](modele-donnees.md), les routes de l'API dans [../api/openapi.yaml](../api/openapi.yaml).

## Vue d'ensemble

```text
 Web (SvelteKit)      Mobile             start.gg (API GraphQL)
      │  ▲              │  ▲                    ▲
      │  │ lecture      │  │ lecture            │ connecteur
      │  │ temps réel   │  │ temps réel         │
      ▼  │              ▼  │                    │
  API Express ───────────► Firestore ◄──────────┘
  (toutes les écritures)   (données + temps réel)
```

- **Toutes les écritures passent par l'API Express.** C'est elle qui vérifie les permissions, verrouille les pronostics sur l'horloge du serveur, écrit le journal d'audit et lance les recalculs.
- **Les clients (web, mobile, dashboard) ne font que lire Firestore**, avec des écoutes en temps réel (`onSnapshot`).
- **Les règles Firestore** ([`firestore.rules`](../../firestore.rules)) interdisent toute écriture depuis un client et n'ouvrent en lecture que ce qui y est listé : tournois et sous-collections, jeux (publics ; seuls les tournois `visibility: 'public'` peuvent être **listés**, une requête doit donc filtrer dessus — un tournoi sur invitation se lit seulement avec son lien) ; profil, notifications, réponses aux Pick'em, pronostics et historique des points (leur propriétaire) ; classement général (public) ; journal d'audit et imports de fichiers (admins). Pour rendre une nouvelle collection lisible, l'ajouter dans ce fichier puis lancer `cd backend && npm run deploy-rules`.
- Les données externes entrent par des **connecteurs** (dossier `backend/src/connectors/`).

## Arborescence

```text
firestore.rules               Règles de sécurité Firestore (lecture seule pour les clients)
backend/
├── src/
│   ├── index.ts              Démarrage du serveur (+ lancement de la synchro automatique)
│   ├── app.ts                Application Express : routes et gestionnaire d'erreurs
│   ├── firebase.ts           Accès Firestore (db) et Auth (auth)
│   ├── auth.ts               Middlewares requireUser / requireAdmin, currentUser(res)
│   ├── errors.ts             HttpError (erreur avec code HTTP et erreurs par champ)
│   ├── oneAtATime.ts         File d'attente : une seule tâche à la fois par clé
│   ├── validation.ts         parse(schéma zod) → erreurs par champ en français, toDate
│   ├── audit.ts              audit() : journal des actions sensibles
│   ├── notifications.ts      notify() : notifications aux utilisateurs
│   ├── pickems/              Pick'em : moteur (engine.ts, fonctions pures), stockage et résolution (store.ts), routes
│   ├── predictions/          Pronostics : moteur de points (lock, rules, scoring, standings, crowd), stockage et classements (store.ts), routes
│   ├── results/
│   ├── simulator/            Simulateur : comptes générés, résultats réalistes (play.ts), tournoi joué via l'API (run.ts)
│   │   └── onResultsChanged.ts  Chaîne de traitement d'un résultat (à appeler après tout résultat)
│   ├── groups/routes.ts      Groupes d'amis : invitation, membres, pronostics verrouillés des amis
│   ├── users/routes.ts       Profil et rôle (/me), rôles gérés par l'admin
│   ├── games/routes.ts       Jeux et statistiques (admin)
│   ├── tournaments/
│   │   ├── engine/           Moteur des formats (fonctions pures) — voir formats.md
│   │   ├── model.ts          Schémas de validation et forme des documents
│   │   ├── results.ts        Validation d'un résultat (BO, format, stats du jeu), forfaits
│   │   ├── store.ts          Chargement d'un tournoi, refreshTournament (recalcul)
│   │   ├── evidence.ts       Pièces jointes des litiges (gardées dans Firestore)
│   │   ├── routes.ts         Création, étapes, duplication / modèles, lancement
│   │   ├── registrations.ts  Inscriptions, liste d'attente, équipes, check-in, modération
│   │   ├── matches.ts        Planning, appel, scores, double confirmation, litiges, forfaits
│   │   └── fileImport/       Import CSV / JSON : lecture, aperçu, import, annulation
│   ├── imports/
│   │   ├── routes.ts         Routes admin /imports
│   │   └── sync.ts           Import, synchronisation, mode dégradé
│   ├── connectors/
│   │   ├── index.ts          Liste des connecteurs (getConnector)
│   │   ├── types.ts          Contrat commun des connecteurs + format des données importées
│   │   └── startgg/
│   │       ├── index.ts      Connecteur start.gg (search, fetchTournament)
│   │       ├── client.ts     Appels HTTP : jeton, limite de requêtes, nouvelles tentatives
│   │       ├── queries.ts    Requêtes GraphQL
│   │       └── mapper.ts     Conversion start.gg → modèle de la plateforme (fonctions pures)
│   └── scripts/              Commandes npm (create-admin, deploy-rules, import-demo)
└── tests/                    Même arborescence que src/
    └── helpers/              Outils de test partagés (fausse base Firestore)
frontend/src/
├── env.ts                    Déclaration des variables d'environnement (SvelteKit 3)
├── app.css                   Composants communs aux couleurs de la charte (card, formulaires, tableaux…)
├── lib/
│   ├── styles/               Charte NOSTRA : nostra.css (variables, boutons, étiquettes) + polices
│   ├── brand/                Logo et icône de cadenas (Logo.svelte, LockIcon.svelte)
│   ├── home/                 Carte de match (MatchCard, match-card.ts testé)
│   ├── firebase.ts           Firebase côté navigateur (auth, db)
│   ├── session.svelte.ts     Utilisateur connecté (réactif)
│   ├── api.ts                Appels à l'API avec le jeton de l'utilisateur
│   ├── focus.ts              Rend le focus après l'envoi d'un formulaire (lecteurs d'écran)
│   ├── types.ts              Forme des documents Firestore + libellés + formatDate
│   ├── matches.ts            Rangement des matchs par phase → poule → tour (fonction pure, testée)
│   ├── bracket.ts            Colonnes d'un arbre, résultat d'un match en toutes lettres (testé)
│   ├── live.svelte.ts        LiveTournament : écoute en temps réel d'un tournoi complet
│   ├── tournamentForm.ts     Formulaire de tournoi ↔ corps de l'API (testé)
│   └── components/
│       ├── SiteHeader.svelte En-tête commun : logo, navigation, administration, compte
│       ├── TournamentList.svelte  Tournois en cartes (accueil, /tournois)
│       ├── SourceInfo.svelte Lien vers la source + état de synchro d'un tournoi importé
│       ├── Bracket.svelte    Vue graphique d'un arbre à élimination, chaque match lu en une phrase
│       ├── MatchList.svelte  Vue en liste des matchs (alternative accessible à l'arbre)
│       ├── StandingsTable.svelte  Classement d'une poule / suisse / FFA
│       ├── MyRegistration.svelte, MyMatches.svelte  Inscription et matchs du joueur connecté
│       ├── GamesEditor.svelte     Saisie des manches et statistiques d'un match
│       └── TournamentEditor.svelte, AdminOnly.svelte, AdminTournamentNav.svelte (en-tête et menu d'un tournoi)  Administration
└── routes/
    ├── +layout.ts            ssr = false : application 100 % navigateur
    ├── +layout.svelte        Charte, en-tête, lien d'évitement, pied de page, focus rendu après un envoi
    ├── +page.svelte          Accueil : match en direct, tournois, comment ça marche, meilleurs pronostiqueurs
    ├── connexion/, inscription/, profil/, notifications/
    ├── tournois/             Liste publique ; [id]/ page d'un tournoi ; [id]/rejoindre/ lien d'équipe
    ├── classements/          Classements général et par saison, liste des badges
    ├── groupes/              Groupes d'amis ; [id]/ classement et pronostics du groupe ; rejoindre/ lien d'invitation
    ├── dashboard/[id]/       Dashboard en direct, plein écran (matchs, arbre, classements, public, Pick'em)
    ├── admin/comptes/        Modération des comptes (admin)
    ├── admin/journal/        Journal d'audit (admin)
    ├── admin/pickem/[id]/    Constructeur de Pick'em (admin)
    ├── admin/pronostics/[id]/ Mode et barème des pronostics (admin)
    ├── admin/imports/        Import start.gg (admin)
    ├── admin/jeux/           Jeux et statistiques (admin)
    └── admin/tournois/       Tournois internes : création, [id]/ configuration, participants, matchs, import
```

À savoir sur **SvelteKit 3** : on importe `#lib/fichier.ts` (avec l'extension, `$lib` n'existe plus) et les variables d'environnement se déclarent dans `src/env.ts`, puis s'importent depuis `$app/env/public`.

## Gestion des erreurs dans les routes

- Pour renvoyer une erreur au client : `throw new HttpError(400, 'message clair avec la correction attendue')`. Le gestionnaire d'erreurs de `app.ts` renvoie `{ error: message }` avec ce code.
- Express 5 attrape les erreurs des routes `async` : pas besoin de `try/catch` ni de `next(error)`.
- Toute autre erreur devient une erreur 500 et est affichée dans la console du serveur.
- Côté web, `api()` (`frontend/src/lib/api.ts`) transforme ces réponses en `Error` avec le même message : il suffit de l'afficher.

## Rôles et connexion

- Le rôle est le _custom claim_ Firebase `role` : `'admin'`, `'player'` ou `'spectator'`.
- Création de compte : le web crée le compte Firebase (e-mail + mot de passe, haché par Firebase), puis appelle `PUT /me { displayName, role }` (joueur ou spectateur, jamais admin) et rafraîchit son jeton (`refreshRole()`).
- Route réservée aux connectés : `requireUser` ; aux admins : `requireAdmin`. Dans la route, `currentUser(res)` donne `{ uid, role, email }`.
- Côté web, `session.role` donne le rôle ; `AdminOnly` masque une page aux non-admins (confort uniquement : l'API vérifie toujours).
- Créer un admin : `cd backend && npm run create-admin -- <email> <mot de passe>`.

## Chaîne de traitement d'un résultat

Un résultat peut arriver de plusieurs façons : saisie de l'admin, déclaration des joueurs, import CSV/JSON, synchronisation start.gg, simulateur. Dans tous les cas, **la même suite d'actions** doit se produire :

```text
résultat enregistré
  → l'arbre avance (qualifiés recalculés)
  → pronostics et Pick'em résolus
  → classements mis à jour
```

**Règle :** cette suite est regroupée dans **une seule fonction**, que tout le monde appelle après avoir écrit un résultat. Personne ne réimplémente la chaîne dans son coin. La suite, jusqu'à l'écran des spectateurs : [temps-reel.md](temps-reel.md).

C'est `onResultsChanged(tournamentId, actorId?)` dans [`backend/src/results/onResultsChanged.ts`](../../backend/src/results/onResultsChanged.ts). Elle est appelée par toutes les routes qui écrivent un résultat (saisie, double confirmation, litige, forfait, disqualification, import de fichier, lancement) et à la fin de `syncTournament`. Étapes en place : 1. l'arbre (`refreshTournament`, qui ne fait rien pour un tournoi importé) ; 2. les Pick'em (`resolvePickems`) ; 3. les points des pronostics et les classements du tournoi et général (`resolvePredictions`).

## Tournois importés : lecture seule

Un tournoi importé a `readOnly: true` : ses résultats ne viennent que de la source. **Toute route qui modifie un tournoi, un match ou un score doit refuser** un tournoi `readOnly` (`throw new HttpError(403, 'Tournoi importé : les résultats viennent de la source')`). On peut en revanche pronostiquer dessus comme sur un tournoi interne.

Toute page qui affiche un tournoi importé doit afficher le composant `SourceInfo` : lien vers la source (règle d'or n° 3) et état de la synchro.

## Connecteurs

Un connecteur implémente l'interface `Connector` de [`backend/src/connectors/types.ts`](../../backend/src/connectors/types.ts). Le guide complet, avec un tutoriel, est dans [../connecteurs/guide.md](../connecteurs/guide.md).

| Méthode                       | Rôle                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| `source`                      | Nom stocké dans `tournament.source` (ex. `'startgg'`).                                  |
| `search(text)`                | Recherche par nom **ou** par URL collée. Renvoie une liste de tournois importables.     |
| `fetchTournament(externalId)` | Renvoie le tournoi complet, **déjà au format de la plateforme** (`ImportedTournament`). |

Le reste du code ne connaît que cette interface. Pour brancher une autre plateforme, on crée un dossier `connectors/<nom>/` qui implémente `Connector` et on l'ajoute en une ligne dans `connectors/index.ts`. Les routes, l'enregistrement, la synchronisation et la page d'import ne changent pas.

### Import et synchronisation (`backend/src/imports/`)

Routes réservées aux admins (détail dans [../api/openapi.yaml](../api/openapi.yaml)) :

| Route                                     | Rôle                                                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /imports/search?q=…&source=…`        | Recherche par nom ou URL. `source` vaut `startgg` par défaut.                                                                         |
| `POST /imports` `{ externalId, source? }` | Importe le tournoi et renvoie `{ tournamentId }` (`<source>-<externalId>`, ex. `startgg-769490`). Un réimport ne crée pas de doublon. |
| `POST /imports/:tournamentId/sync`        | Synchronise tout de suite, sans attendre la synchro automatique.                                                                      |

Fonctionnement :

- **Enregistrement** : le tournoi va dans `tournaments/<source>-<externalId>` et ses phases, participants et matchs dans des sous-collections. Les id des documents sont ceux de la source, donc une synchro réécrit les mêmes documents.
- **Synchro automatique** : toutes les 2 minutes, pour chaque tournoi importé qui n'est pas terminé (`status != 'finished'`). Un tournoi terminé ne se synchronise plus qu'avec la route `/sync`.
- **Peu d'écritures** : Firestore facture chaque écriture, donc la synchro ne réécrit que les documents qui ont changé. Elle garde en mémoire la dernière version écrite ; au redémarrage du serveur, la première synchro réécrit tout. Un import (ou réimport) réécrit toujours tout.
- **Mode dégradé** : si la source échoue, rien n'est effacé, les données déjà en base restent affichées. L'erreur est notée dans `syncError` et `lastSyncedAt` garde la date de la dernière synchro réussie ; `SourceInfo` affiche alors « données du <date>, source indisponible ». La synchro suivante réessaie toute seule, et `syncError` repasse à `null` dès qu'elle réussit.
- **La source fait foi** : un match ou un participant qu'elle ne renvoie plus est supprimé. Un match renuméroté (même phase, même tour, mêmes adversaires) garde ses pronostics, un résultat corrigé est noté dans le journal d'audit. Par prudence, une réponse sans aucun match ne supprime rien. Les pronostics d'un match vraiment supprimé restent dans leur dernier état.
- **Limite connue** : `POST /imports` attend la fin de l'import : quelques secondes pour un tournoi de démo, quelques minutes pour un très gros tournoi.

### Spécificités de start.gg

- Un « tournoi » start.gg regroupe plusieurs **events** (un par jeu). Chez nous, un tournoi = un jeu : **on importe un event**. `externalId` = id de l'event.
- Jeton personnel dans `STARTGG_API_TOKEN` (`backend/.env`), jamais dans le dépôt.
- Limites : 80 requêtes par minute (le client espace les requêtes de 750 ms) et 1000 objets par requête. start.gg compte les objets **réellement renvoyés** : les sets sont récupérés 15 par page (pire cas d'un BO5 avec personnages ≈ 51 objets).
- Durées mesurées : environ 6 s pour un tournoi de 20 à 30 joueurs, 2 min 45 pour un très gros tournoi (1253 joueurs, 2504 matchs).
- En cas de limite atteinte, le client réessaie 3 fois avec une attente croissante, puis lève une `StartggError` (renvoyée en 502).
- Les personnages joués ne sont présents que si l'organisateur les a saisis sur start.gg.

### Données de démo

`cd backend && npm run import-demo` importe les 2 tournois start.gg de la démo (terminés, avec les personnages joués). La liste est dans `backend/src/scripts/import-demo.ts`.

### Déploiement

- **Automatique à chaque merge sur `main`** (job `deploy` de `.github/workflows/ci.yml`, après format, backend et frontend) : règles Firestore (`npm run deploy-rules`) puis données de démo (`npm run import-demo`). Les identifiants viennent des **secrets GitHub** (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `STARTGG_API_TOKEN`). Ne jamais déployer les règles depuis une branche non mergée : elles s'appliquent à toute l'équipe.
- **Nouveau développeur** : `npm run setup` à la racine (`scripts/setup.mjs`) installe tout et crée les `.env`, puis `npm run demo` (`scripts/demo.mjs`) lance la plateforme sur l'**émulateur Firebase** avec des tournois simulés, sans identifiants. Le projet `demo-nostra` n'existe pas chez Firebase (préfixe réservé `demo-`) : aucun quota n'est consommé. `backend/src/firebase.ts` refuse de démarrer si un émulateur est configuré avec un vrai projet. La CI rejoue ce parcours à chaque push (job `newcomer`), avec l'audit d'accessibilité.
- **Protection de l'API** (`backend/src/security.ts`) : en-têtes de sécurité, et 300 requêtes par minute et par compte (429 au-delà, admins exemptés). La limite est par compte et non par IP, car le public d'une salle partage la même adresse.
- **Plateforme en ligne** : une image Docker (`Dockerfile`) où l'API sert aussi le site construit (`WEB_DIR`, API sous `/api`, port 6100), publiée sur GitHub Container Registry par le job `docker` de la CI, puis installée sur le Mac mini par Watchtower (`deploy/`). Voir l'[ADR 0002](../adr/0002-deploiement.md).
- **Migrations** : `npm run migrate` (`backend/src/scripts/migrate.ts`), lancé par le job de déploiement après les règles. Chaque migration est sans effet si elle est déjà faite.
- La synchro automatique tourne dans le serveur Express (`setInterval`) : il faut un hébergement où **le serveur reste allumé**. Sur un hébergement qui met le serveur en veille ou le lance à la demande, la synchro ne tournerait pas.

## Code réutilisable

| Quoi                                                                      | Où                                                     | Quand l'utiliser                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ------------------------------------------------------                    | --------------------------------------------------     | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------                                                                        |
| --------------------------------------------------------                  | --------------------------------------------------     | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------                                                                        |
| ------------------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------                                                                        |
| `db`, `auth`                                                              | `backend/src/firebase.ts`                              | Tout accès à Firestore ou Firebase Auth côté serveur. Ne jamais réinitialiser Firebase.                                                                                                                                                                                                 |
| `requireAdmin`, `requireUser`, `currentUser`                              | `backend/src/auth.ts`                                  | Middlewares à mettre sur toute route protégée ; `currentUser(res)` dans la route.                                                                                                                                                                                                       |
| `parse(schema, body)`                                                     | `backend/src/validation.ts`                            | Valider un corps de requête avec zod : erreur 400 avec un message par champ (`fields`), en français.                                                                                                                                                                                    |
| `audit(action, userId, tournamentId, details)`                            | `backend/src/audit.ts`                                 | Journaliser une action sensible.                                                                                                                                                                                                                                                        |
| `notify(userIds, { type, message, tournamentId })`                        | `backend/src/notifications.ts`                         | Prévenir des utilisateurs (web et mobile lisent `notifications`).                                                                                                                                                                                                                       |
| `onResultsChanged(tournamentId)`                                          | `backend/src/results/onResultsChanged.ts`              | **Après toute écriture de résultat.** Y ajouter les étapes pronostics / Pick'em / classements.                                                                                                                                                                                          |
| `loadTournament`, `refreshTournament`                                     | `backend/src/tournaments/store.ts`                     | Charger un tournoi complet (phases, participants, matchs) ; recalculer l'arbre (un seul recalcul à la fois par tournoi).                                                                                                                                                                |
| `availableQuestions`, `resolveQuestion`, `scoreAnswer`                    | `backend/src/pickems/engine.ts`                        | Moteur des Pick'em (fonctions pures) : questions résolubles, bonne réponse, points. Ajouter un modèle : voir `docs/technique/pickem.md`.                                                                                                                                                |
| `resolvePickems(tournamentId)`, `loadPickemData`                          | `backend/src/pickems/store.ts`                         | Résoudre les Pick'em d'un tournoi (déjà appelé par `onResultsChanged`) ; données d'un tournoi pour le moteur.                                                                                                                                                                           |
| `resolvePredictions(tournamentId)`, `scheduleCrowd`                       | `backend/src/predictions/store.ts`                     | Noter les pronostics et mettre à jour les classements (déjà appelé par `onResultsChanged`) ; répartition du public.                                                                                                                                                                     |
| `scoreAll`, `computeStandings`, `rankRows`, `crowdSplit`, `isMatchLocked` | `backend/src/predictions/`                             | Moteur de points (fonctions pures, partie 3) : voir `docs/technique/pronostics.md`.                                                                                                                                                                                                     |
| `simulateTournament(options)`                                             | `backend/src/simulator/run.ts`                         | Créer et jouer un tournoi complet via l'API (démo, tests de bout en bout, tests de charge).                                                                                                                                                                                             |
| `deleteTournamentData(id)`, `cleanSimulation`                             | `backend/src/simulator/clean.ts`                       | Supprimer un tournoi et toutes ses données (hors journal d'audit) ; nettoyer les données de simulation.                                                                                                                                                                                 |
| `accounts(role, n)`, `call(account, method, path, body)`                  | `backend/src/simulator/accounts.ts`                    | Comptes générés connectés, et appels à l'API en leur nom.                                                                                                                                                                                                                               |
| `playDuel`, `playFfa`, `createRandom`                                     | `backend/src/simulator/play.ts`                        | Résultats réalistes et reproductibles (graine).                                                                                                                                                                                                                                         |
| `mapLimit(items, n, task)`                                                | `backend/src/simulator/mapLimit.ts`                    | Lancer des tâches en parallèle, au plus n à la fois.                                                                                                                                                                                                                                    |
| Moteur de formats                                                         | `backend/src/tournaments/engine/`                      | `generatePhase`, `resolveTournament`, `computeStandings` : fonctions pures (utiles au simulateur).                                                                                                                                                                                      |
| `recordResult`, `recordForfeit`                                           | `backend/src/tournaments/results.ts`                   | Valider et appliquer un résultat à un match (fonctions pures).                                                                                                                                                                                                                          |
| `HttpError`                                                               | `backend/src/errors.ts`                                | Renvoyer une erreur avec un code HTTP depuis une route (voir « Gestion des erreurs »).                                                                                                                                                                                                  |
| `oneAtATime(clé, tâche)`                                                  | `backend/src/oneAtATime.ts`                            | Empêcher deux exécutions simultanées d'une même tâche (ex. deux recalculs du même tournoi). Valable pour un seul serveur.                                                                                                                                                               |
| Types du modèle importé                                                   | `backend/src/connectors/types.ts`                      | `TournamentStatus`, `PhaseFormat`, `ImportedMatch`… plutôt que redéfinir ces types.                                                                                                                                                                                                     |
| `Connector`                                                               | `backend/src/connectors/types.ts`                      | Pour écrire un nouveau connecteur.                                                                                                                                                                                                                                                      |
| `getConnector(source)`                                                    | `backend/src/connectors/index.ts`                      | Obtenir un connecteur. Toujours passer par là (une seule instance, limite de requêtes partagée).                                                                                                                                                                                        |
| `StartggError`                                                            | `backend/src/connectors/startgg/client.ts`             | Erreur levée quand start.gg échoue (502).                                                                                                                                                                                                                                               |
| `importTournament`, `syncTournament`                                      | `backend/src/imports/sync.ts`                          | Importer ou resynchroniser un tournoi externe (ex. depuis le simulateur ou la démo).                                                                                                                                                                                                    |
| Fausse base Firestore                                                     | `backend/tests/helpers/fakeFirestore.ts`               | Tester du code qui lit ou écrit dans Firestore, en mémoire. Exemple : `tests/imports.test.ts`.                                                                                                                                                                                          |
| Simuler une API externe dans un test                                      | `backend/tests/connectors/startgg.test.ts`             | `vi.stubGlobal('fetch', fetchMock)` : les tests tournent sans connexion.                                                                                                                                                                                                                |
| `auth`, `db` (navigateur)                                                 | `frontend/src/lib/firebase.ts`                         | Lire Firestore en temps réel, se connecter.                                                                                                                                                                                                                                             |
| `session`                                                                 | `frontend/src/lib/session.svelte.ts`                   | Savoir qui est connecté (`session.user`, `session.ready`).                                                                                                                                                                                                                              |
| `api(path, { method, body })`                                             | `frontend/src/lib/api.ts`                              | Tout appel à l'API (ajoute le jeton, renvoie des erreurs lisibles). `fieldError(error, 'champ')` : message à afficher sous un champ.                                                                                                                                                    |
| `apiFile(path)`                                                           | `frontend/src/lib/api.ts`                              | Télécharger un fichier servi par l'API (renvoie un `Blob`), ex. pièce jointe d'un litige.                                                                                                                                                                                               |
| `evidenceError`, `readEvidence`                                           | `frontend/src/lib/evidence.ts`                         | Vérifier (format, 500 Ko) et lire un fichier de preuve avant de l'envoyer.                                                                                                                                                                                                              |
| `answerText`, `outcomeText`, `successText`                                | `frontend/src/lib/pickems.ts`                          | Afficher une réponse Pick'em, le résultat d'une réponse et un taux de réussite (dashboard).                                                                                                                                                                                             |
| `PickemSection`                                                           | `frontend/src/lib/components/PickemSection.svelte`     | Section Pick'em d'une page de tournoi (répondre, résultats).                                                                                                                                                                                                                            |
| `PredictionSection`                                                       | `frontend/src/lib/components/PredictionSection.svelte` | Section Pronostics d'une page de tournoi.                                                                                                                                                                                                                                               |
| `npm run audit:a11y`                                                      | `frontend/scripts/audit-a11y.mjs`                      | Audit d'accessibilité automatique (axe-core, clavier, zoom 200 %) : voir `docs/accessibilite/audit.md`.                                                                                                                                                                                 |
| `isOpen`, `exactScores`, `crowdText`, `predictionOutcomeText`             | `frontend/src/lib/predictions.ts`                      | Afficher les pronostics, la répartition du public et leurs résultats.                                                                                                                                                                                                                   |
| `LiveTournament`                                                          | `frontend/src/lib/live.svelte.ts`                      | Écouter un tournoi complet en temps réel (`live.watch(id)` dans un `$effect`), `live.nameOf(id)`.                                                                                                                                                                                       |
| `Bracket`, `MatchList`, `StandingsTable`                                  | `frontend/src/lib/components/`                         | Afficher un arbre (graphique + liste) ou un classement (dashboard compris).                                                                                                                                                                                                             |
| `describeMatch`, `bracketSections`                                        | `frontend/src/lib/bracket.ts`                          | Résultat d'un match en toutes lettres ; colonnes d'un arbre.                                                                                                                                                                                                                            |
| Types, `STATUS_LABELS`, `formatDate`                                      | `frontend/src/lib/types.ts`                            | Typer les documents Firestore et afficher statuts et dates en français.                                                                                                                                                                                                                 |
| `groupMatches(phases, matches)`                                           | `frontend/src/lib/matches.ts`                          | Ranger les matchs par phase → poule → tour (vue liste d'un arbre, dashboard…).                                                                                                                                                                                                          |
| `SourceInfo`                                                              | `frontend/src/lib/components/`                         | Sur toute page qui affiche un tournoi importé.                                                                                                                                                                                                                                          |
| Classes CSS de base                                                       | `frontend/src/app.css`                                 | `card` (bloc), `grid` (grille de blocs), `inline-form`, `toggle-group` (boutons accolés), `field`, `hint`, `error`, `notice`, `muted`, `table-wrapper`. Réutiliser plutôt qu'ajouter du CSS dans les pages.                                                                             |
| Charte : variables et éléments de marque                                  | `frontend/src/lib/styles/nostra.css`                   | Couleurs `--color-*` (jamais de couleur en dur), `--font-*`, `--space-*` ; boutons (`<button>` = principal, `secondary`, liens `btn` / `btn btn-primary`, `btn-sm`) ; `label`, `tag`, `tag-mine`, `tag-danger`, `live`, `mono`, `visually-hidden`. Règles : `docs/charte-graphique.md`. |
| `TournamentList`, `SiteHeader`, `Logo`, `MatchCard` + `toCardMatch`       | `frontend/src/lib/components/`, `brand/`, `home/`      | Cartes de tournois, en-tête du site, logo, carte d'un match avec la répartition du public.                                                                                                                                                                                              |

Formulaires et lecteurs d'écran : désactiver le bouton pendant l'envoi (`disabled={busy}`) et marquer les champs en erreur (`aria-invalid`, message lié par `aria-describedby`) suffit. `keepFocusAfterSubmit` (`frontend/src/lib/focus.ts`, appelée une fois dans le layout) rend ensuite le focus au premier champ en erreur, sinon au bouton. Une erreur qui ne concerne aucun champ s'affiche avec `role="alert"`. Si un clic remplace le bouton par un panneau (ou l'inverse), déplacer le focus soi-même (voir `open`/`close` dans la page admin des matchs).

## Règles pour garder le code propre

- **Pas de code « pour plus tard »** : une fonction n'est ajoutée que si elle est utilisée tout de suite.
- **Réutiliser avant d'écrire** : consulter le tableau ci-dessus.
- **Logique métier en fonctions pures** (comme `mapper.ts` ou `matches.ts`), séparée des appels réseau et de Firestore : plus simple à tester et à expliquer.
- **Mettre ce document à jour** dans la même PR que le code.
