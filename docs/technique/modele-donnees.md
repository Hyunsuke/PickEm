# Modèle de données (Firestore)

> Toute modification du modèle se fait dans ce fichier **et** dans le code, dans la même PR.

## Principes

- **Un seul modèle pour tous les tournois.** Un tournoi interne et un tournoi importé (start.gg ou autre) ont exactement la même forme. Seuls les champs `source`, `readOnly`, `externalId` et `sourceUrl` les distinguent. Les arbres, les pronostics, les Pick'em et les classements n'ont donc jamais besoin de savoir d'où viennent les données.
- **Les clients ne font que lire** Firestore (écoutes en temps réel). Toutes les écritures passent par l'API. Les collections lisibles par les clients sont listées dans [`firestore.rules`](../../firestore.rules).
- **Dates** : type `Timestamp` Firestore (`Date` côté code).
- **Identifiants** : pour un tournoi importé, l'id des sous-documents (phase, participant, match) est **l'id de la source**. Une synchronisation réécrit donc les mêmes documents au lieu d'en créer de nouveaux.

## Vue d'ensemble

```text
users/{uid}
games/{gameId}
tournaments/{tournamentId}
  ├── phases/{phaseId}
  ├── participants/{participantId}
  ├── matches/{matchId}            (les manches sont dans le match)
  ├── pickems/{questionId}
  ├── crowd/{matchId}              (répartition du public)
  └── live/standings               (pronostiqueurs du tournoi)
predictions/{predictionId}         (pronostics, match par match ou arbre complet)
pickemAnswers/{answerId}
leaderboard/general                (et leaderboard/season_{saison})
pointsHistory/{id}                 (points modifiés par une correction)
groups/{groupId}
groupInvites/{code}                (jamais lu par les clients)
auditLog/{entryId}
notifications/{notificationId}
disputeEvidence/{id}               (pièces jointes des litiges, jamais lues par les clients)
fileImports/{importId}             (historique des imports CSV/JSON, pour l'annulation)
tournamentSecrets/{tournamentId}   (code d'invitation, jamais lu par les clients)
teamInvites/{token}                (liens d'invitation d'équipe, jamais lus par les clients)
```

## `tournaments/{tournamentId}`

| Champ          | Type                                    | Description                                                                         |
| -------------- | --------------------------------------- | ----------------------------------------------------------------------------------- |
| `name`         | string                                  | Nom affiché.                                                                        |
| `game`         | string                                  | Nom du jeu. Pour un tournoi interne, `gameId` pointe en plus vers `games/{gameId}`. |
| `status`       | `'upcoming' \| 'ongoing' \| 'finished'` | État du tournoi.                                                                    |
| `startAt`      | Timestamp \| null                       | Début prévu.                                                                        |
| `source`       | `'internal' \| 'startgg'`               | Origine des données. Un nouveau connecteur ajoute sa valeur ici.                    |
| `readOnly`     | boolean                                 | `true` pour un import : les résultats ne viennent que de la source.                 |
| `externalId`   | string \| null                          | Id du tournoi chez la source (pour start.gg, l'id de l'_event_).                    |
| `sourceUrl`    | string \| null                          | Lien vers la page d'origine, **affiché obligatoirement** (règle d'or n° 3).         |
| `lastSyncedAt` | Timestamp \| null                       | Dernière synchronisation réussie (imports seulement).                               |
| `syncError`    | string \| null                          | Dernière erreur de synchronisation, affichée à l'admin (imports seulement).         |

Champs des tournois internes (`source: 'internal'`, `readOnly: false`). Schéma de validation : `tournamentSchema` dans [`backend/src/tournaments/model.ts`](../../backend/src/tournaments/model.ts).

| Champ             | Type                                                                        | Description                                                                                                                                                                                                             |
| ----------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gameId`          | string                                                                      | Jeu (`games/{gameId}`) ; `game` reprend son nom.                                                                                                                                                                        |
| `endAt`           | Timestamp \| null                                                           | Fin prévue.                                                                                                                                                                                                             |
| `location`        | `{ mode: 'online' \| 'onsite' \| 'hybrid', address: string \| null }`       | Lieu. Adresse obligatoire en présentiel ou mixte.                                                                                                                                                                       |
| `visibility`      | `'public' \| 'invite'`                                                      | Sur invitation : non listé (les règles Firestore refusent de le lister, sauf aux admins), accessible par son lien, inscription avec le code de `tournamentSecrets/{id}`. Les tournois importés ont toujours `'public'`. |
| `description`     | string                                                                      | Présentation.                                                                                                                                                                                                           |
| `rules`           | string                                                                      | Règlement.                                                                                                                                                                                                              |
| `participantType` | `'solo' \| 'team'`                                                          |                                                                                                                                                                                                                         |
| `teamSize`        | `{ min, max }` \| null                                                      | Équipes : `min` titulaires, `max` membres au total (titulaires + remplaçants).                                                                                                                                          |
| `registration`    | `{ mode: 'open' \| 'approval', maxParticipants: number, closesAt }`         | Au-delà de `maxParticipants` : liste d'attente.                                                                                                                                                                         |
| `customFields`    | `{ key, label, type: 'text' \| 'number' \| 'choice', required, choices }[]` | Champs demandés à l'inscription (pseudo en jeu, rang…). Valeurs dans `participants.fields`.                                                                                                                             |
| `checkIn`         | `{ opensAt, closesAt }` \| null                                             | Plage de check-in, avant `startAt`.                                                                                                                                                                                     |
| `isTemplate`      | boolean                                                                     | Modèle pour tournois récurrents : jamais lancé ni listé ; on le duplique.                                                                                                                                               |
| `createdBy`       | string                                                                      | uid de l'admin.                                                                                                                                                                                                         |
| `startedAt`       | Timestamp                                                                   | Date du lancement (génération des matchs).                                                                                                                                                                              |

`status` : `upcoming` jusqu'au lancement, `ongoing` ensuite, `finished` quand toutes les étapes sont terminées (calculé par le moteur).

## `tournaments/{id}/phases/{phaseId}`

Une phase = une étape du tournoi (poules, puis arbre final…).

| Champ    | Type                                                                                           | Description                             |
| -------- | ---------------------------------------------------------------------------------------------- | --------------------------------------- |
| `name`   | string                                                                                         | Ex. « Poules », « Arbre final ».        |
| `order`  | number                                                                                         | Ordre de la phase dans le tournoi.      |
| `format` | `'single_elimination' \| 'double_elimination' \| 'round_robin' \| 'swiss' \| 'ffa' \| 'other'` | `'other'` = format importé non reconnu. |

Champs supplémentaires des tournois internes (schéma : `phaseSchema` dans `model.ts`, détail des formats dans [formats.md](formats.md)) :

| Champ           | Type                                                                | Description                                                                                                                                                                                                              |
| --------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `settings`      | objet                                                               | `bestOf`, `bestOfByRound` (`{ "3": 5 }`), `points` (`win`/`draw`/`loss`), `placementPoints` (FFA), `tiebreakers`, `seeding` (`auto`/`manual`), `groupCount`, `swissRounds`, `lobbySize`, `ffaRounds`, `grandFinalReset`. |
| `qualification` | `{ fromPhaseId, perGroup, pairing: 'cross' \| 'standard' }` \| null | D'où viennent les participants de l'étape (null pour la première).                                                                                                                                                       |
| `status`        | `'pending' \| 'ongoing' \| 'finished'`                              | Calculé par le moteur.                                                                                                                                                                                                   |
| `standings`     | `{ group: string \| null, rows: StandingRow[] }[]` \| null          | Classement en direct (poules, suisse, FFA) : rang, points, V/N/D, manches, Buchholz. Prêt à afficher.                                                                                                                    |

## `tournaments/{id}/participants/{participantId}`

Un participant = un joueur solo **ou** une équipe.

| Champ       | Type           | Description                       |
| ----------- | -------------- | --------------------------------- |
| `name`      | string         | Pseudo ou nom d'équipe.           |
| `seed`      | number \| null | Tête de série.                    |
| `placement` | number \| null | Classement final (1 = vainqueur). |

Champs supplémentaires des tournois internes (`ParticipantDoc` dans `model.ts`). **Une équipe est un participant** : ses membres sont dans le document.

| Champ          | Type                                                           | Description                                                                                       |
| -------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `status`       | voir ci-dessous                                                | État de l'inscription.                                                                            |
| `memberIds`    | string[]                                                       | uid des comptes liés (le joueur solo, ou les membres de l'équipe). Pour retrouver « mes » matchs. |
| `captainId`    | string \| null                                                 | Capitaine (équipes).                                                                              |
| `members`      | `{ userId: string \| null, name, role: 'starter' \| 'sub' }[]` | Effectif. `userId` null pour un participant importé par fichier (sans compte).                    |
| `fields`       | `{ [key]: string \| number }`                                  | Valeurs des champs personnalisés.                                                                 |
| `registeredAt` | Timestamp                                                      | Ordre de la liste d'attente.                                                                      |
| `checkedInAt`  | Timestamp \| null                                              |                                                                                                   |

Statuts : `pending` (attend la validation de l'admin), `registered`, `waitlist`, `checked_in`, `absent` (check-in manqué, remplacé), `withdrawn`, `rejected`, `disqualified`. Seuls `registered` et `checked_in` occupent une place ; au lancement, seuls les `checked_in` jouent si un check-in est prévu.

## `tournaments/{id}/matches/{matchId}`

| Champ       | Type                                                         | Description                                                                                                                                       |
| ----------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `phaseId`   | string                                                       | Phase du match.                                                                                                                                   |
| `group`     | string \| null                                               | Poule du match dans sa phase (ex. « A1 »). Une phase sans poules n'en a qu'une.                                                                   |
| `round`     | number                                                       | Numéro du tour. **Négatif = tableau des perdants** en double élimination (même convention que start.gg).                                          |
| `roundName` | string                                                       | Ex. « Demi-finale ».                                                                                                                              |
| `status`    | `'upcoming' \| 'ongoing' \| 'finished'`                      | État du match.                                                                                                                                    |
| `startAt`   | Timestamp \| null                                            | Horaire prévu. Sert aussi au **verrouillage des pronostics**. Au lancement : heure du tournoi pour le 1er tour si elle est à venir, sinon `null`. |
| `resultAt`  | Timestamp \| null                                            | Heure du dernier résultat saisi (tournois internes) : « derniers résultats » du dashboard.                                                        |
| `slots`     | `{ participantId: string \| null, score: number \| null }[]` | Un emplacement par participant : 2 en duel, plus en FFA. `participantId: null` = place pas encore connue ou exempt.                               |
| `winnerId`  | string \| null                                               | Participant vainqueur.                                                                                                                            |
| `forfeit`   | boolean                                                      | Forfait ou disqualification.                                                                                                                      |
| `games`     | `Game[]`                                                     | Les manches, dans le document du match (au plus quelques-unes par match).                                                                         |

Champs supplémentaires des tournois internes (`MatchDoc` dans `model.ts`) :

| Champ                        | Type                                                                                                        | Description                                                                                                           |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `position`                   | number                                                                                                      | Place du match dans son tour (affichage de l'arbre).                                                                  |
| `bestOf`                     | number                                                                                                      | BO du match.                                                                                                          |
| `slots[].source`             | `{ type: 'winner' \| 'loser', matchId }` \| `{ type: 'qualified', phaseId, group, rank }` \| null           | D'où vient l'occupant de la place (null = placé au lancement).                                                        |
| `slots[].placement`          | number \| null                                                                                              | FFA : place obtenue (1 = premier). `score` = points de placement.                                                     |
| `bye`                        | boolean                                                                                                     | Exempt : le seul participant est qualifié d'office. Pas de pronostic dessus.                                          |
| `skipped`                    | boolean                                                                                                     | Match pas joué (revanche de grande finale inutile).                                                                   |
| `resetOf`                    | string \| null                                                                                              | Revanche de grande finale : id de la grande finale.                                                                   |
| `durationMinutes`, `station` | number \| null, string \| null                                                                              | Planning : durée estimée, poste / table / terrain.                                                                    |
| `reports`                    | `{ [participantId]: { scores, ranking, games, by, at } }`                                                   | Déclarations des participants (double confirmation).                                                                  |
| `dispute`                    | `{ status: 'open' \| 'resolved', reason, evidenceUrl, evidenceFile, openedBy, openedAt, decision }` \| null | Litige. `evidenceFile` : `{ id, name, type, size }` de la pièce jointe (contenu dans `disputeEvidence/{id}`) ou null. |
| `forfeitReason`              | `'forfeit' \| 'disqualification' \| 'late'` \| null                                                         |                                                                                                                       |

Pour un match nul (poules, suisse), `status = 'finished'` et `winnerId = null`.

### Manche (`Game`, dans `matches.games`)

| Champ      | Type                                                                | Description                                                                      |
| ---------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `number`   | number                                                              | Numéro de la manche (1, 2, 3…).                                                  |
| `winnerId` | string \| null                                                      | Vainqueur de la manche.                                                          |
| `map`      | string \| null                                                      | Carte ou terrain.                                                                |
| `stats`    | `{ participantId: string, key: string, value: string \| number }[]` | Statistiques relevées. `key` reprend la clé définie dans `games/{gameId}.stats`. |

Clés connues : `character` (personnage joué), fournie par start.gg quand l'organisateur l'a saisie. Les jeux internes ajoutent leurs propres clés (`kills`, `goals`, `mvp`…). Les Pick'em s'appuient sur ces clés : une question n'est proposée que si la clé existe dans les données du tournoi.

## `games/{gameId}`

Les jeux déclarés par l'admin et leurs statistiques (schéma : `gameSchema` dans `backend/src/games/routes.ts`). Lisibles par tous.

| Champ   | Type                                                                           | Description                                                                                                                         |
| ------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `name`  | string                                                                         | Nom du jeu.                                                                                                                         |
| `kind`  | `'esport' \| 'board' \| 'sport' \| 'other'`                                    |                                                                                                                                     |
| `stats` | `{ key, label, type: 'choice' \| 'number' \| 'boolean', choices: string[] }[]` | Statistiques relevées à chaque manche. `key` = clé dans `Game.stats`. `boolean` (MVP…) : présent avec la valeur 1 quand c'est vrai. |

L'API vérifie chaque statistique envoyée dans un résultat : clé déclarée, nombre pour `number`, valeur de la liste pour `choice`.

## `users/{uid}`

Le rôle est porté par le _custom claim_ Firebase `role` (`'admin'`, `'player'` ou `'spectator'`). L'API le lit avec `requireUser` / `requireAdmin` (`backend/src/auth.ts`) ; un compte sans rôle est traité comme spectateur. Le document contient `displayName`, `role` (copie du claim, pour l'affichage), `suspended` (compte suspendu par un admin) et `updatedAt`. Lisible par son propriétaire et par les admins. Le mot de passe est géré (haché) par Firebase Authentication, jamais par la plateforme.

## `auditLog/{entryId}`

Journal des actions sensibles : `action`, `userId`, `tournamentId`, `at`, `details`. Écrit avec `audit()` (`backend/src/audit.ts`), lisible par les admins uniquement.

Actions des tournois internes : `score_correction` (avant/après), `result_invalidated` (résultat effacé par un recalcul en cascade), `dispute_decision`, `forfeit`, `disqualification`, `participant_removed`, `file_import`, `file_import_undo`, `role_change` ; Pick'em : `pickem_created`, `pickem_resolved`, `pickem_cancelled` ; comptes : `account_renamed`, `account_suspended`, `account_restored`. Une nouvelle action s'ajoute au type `AuditAction` et aux libellés de `frontend/src/lib/audit.ts`.

## `notifications/{notificationId}`

`userId`, `tournamentId`, `matchId`, `type` (`match_called`, `schedule_changed`, `result_confirmed`, `dispute_opened`, `dispute_resolved`, `registration_update`, `pickem_cancelled`), `message` (en français, prêt à afficher), `read`, `at`. Écrites avec `notify()` (`backend/src/notifications.ts`). Chacun ne lit que les siennes ; l'application mobile peut s'en servir pour ses notifications.

## `tournaments/{id}/pickems/{questionId}`

Une question Pick'em (voir [pickem.md](pickem.md)). Publique. L'id est celui du modèle (`winner`, `most_picked-character`…) : une question n'est posée qu'une fois par tournoi.

| Champ                                  | Type                                                                   | Description                                                                   |
| -------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `template`                             | string                                                                 | Modèle (`most_picked`, `top_stat`, `count`, `winner`, `top_n`…).              |
| `params`                               | `{ statKey?, metric?, n?, seedAbove? }`                                | Réglages du modèle.                                                           |
| `category`                             | string                                                                 | Catégorie affichée (« Le plus choisi », « Classement »…).                     |
| `title`                                | string                                                                 | La question, prête à afficher.                                                |
| `answerType`                           | `'choice' \| 'participant' \| 'participants' \| 'number' \| 'boolean'` | Forme de la réponse attendue.                                                 |
| `choices`                              | string[]                                                               | Valeurs possibles (`choice`).                                                 |
| `size`                                 | number \| null                                                         | Top N : nombre de participants à choisir.                                     |
| `open`                                 | boolean                                                                | Réponse libre : `choices` ne sont que des suggestions (statistique d'import). |
| `points`                               | number                                                                 | Points d'une bonne réponse.                                                   |
| `closesAt`                             | Timestamp                                                              | Clôture des réponses (horloge du serveur).                                    |
| `status`                               | `'open' \| 'resolved' \| 'cancelled'`                                  |                                                                               |
| `correctAnswer`                        | réponse \| null                                                        | Bonne(s) réponse(s) une fois résolue (plusieurs en cas d'égalité).            |
| `cancelReason`                         | string \| null                                                         | Donnée manquante qui a fait annuler la question.                              |
| `stats`                                | `{ answers, correct }`                                                 | Taux de réussite (dashboard).                                                 |
| `createdBy`, `createdAt`, `resolvedAt` |                                                                        |                                                                               |

## `pickemAnswers/{tournamentId}_{questionId}_{userId}`

Une réponse : `tournamentId`, `questionId`, `userId`, `answer`, `answeredAt`, `outcome` (`pending`, `correct`, `wrong`, `void`), `points`. Écrite par l'API ; chacun ne lit que les siennes (requête filtrée sur `userId`). Les classements de pronostiqueurs additionnent ces `points`.

## Pronostics

Voir [pronostics.md](pronostics.md). Barème : champ `scoring` du tournoi (`winnerPoints`, `exactScoreBonus`, `bracketPoints`, `roundGrowth`), barème par défaut s'il est absent. Mode : champ `predictions` du tournoi (`{ mode, phases }`, avec `mode` = `'match'`, `'bracket'` ou `'both'`), match par match s'il est absent. Un match porte `bracketOnly: true` si sa phase n'accepte que les arbres complets.

### `predictions/{tournamentId}_{userId}_{matchId}`

`tournamentId`, `userId`, `kind` (`'match'`), `matchId`, `winnerId`, `score` (`{ winner, loser }`, vu du vainqueur, ou null), `updatedAt`, puis le résultat écrit par l'API : `outcome` (`pending`, `correct`, `wrong`, `void`), `points`, `exact`. Chacun ne lit que les siens.

### `predictions/{tournamentId}_{userId}_bracket_{phaseId}`

L'arbre complet d'une phase : `tournamentId`, `userId`, `kind` (`'bracket'`), `phaseId`, `picks` (`{ [matchId]: participantId }`), `updatedAt`, `outcome` (`pending` tant que la phase n'est pas finie, puis `scored`), `points`, `correct`, `wrong`. Chacun ne lit que les siens.

### `tournaments/{id}/crowd/{matchId}`

Répartition du public : `shares` (`{ participantId, votes, percent }[]`, la somme des pourcentages fait 100), `total`, `updatedAt`. Publique.

### `tournaments/{id}/live/standings`

Classement des pronostiqueurs du tournoi (pronostics + Pick'em) : `rows` (top 20 : `userId`, `name`, `rank`, `points`, `correct`, `exact`, `wrong`), `totals` (`{ [userId]: { points, correct, exact, wrong } }` pour tout le monde), `badges` (`{ [userId]: badge[] }`, une fois le tournoi terminé), le détail `predictionTotals`, `bracketTotals` et `pickemTotals`, `scored` (signature de chaque match noté : seuls les pronostics des matchs dont la signature change sont relus), `players`, `updatedAt`. Public.

### `leaderboard/general` et `leaderboard/season_{saison}`

Classement général, tous tournois confondus, et un classement par saison (ex. `season_2026-2027`, de septembre à août) : `rows` (top 20, même forme, plus `title` : le badge le plus prestigieux), `totals` (comme ci-dessus, tout le monde), `badges` (`{ [userId]: { [badge]: nombre } }`), `players`, `updatedAt`. Le général contient aussi `seasons`, la liste des saisons. Public.

### `pointsHistory/{id}`

Points d'un pronostic modifiés par une correction de score : `userId`, `tournamentId`, `predictionId`, `matchId`, `before`, `after`, `reason`, `at`. Chacun lit les siennes.

## `groups/{groupId}`

Groupe d'amis privé : `name`, `ownerId`, `memberIds` (pour les règles et la requête `array-contains`), `members` (`{ userId, name }[]`), `createdAt`. Lisible par ses membres uniquement. Le classement du groupe n'est pas stocké : il est calculé à partir des `totals`.

## `groupInvites/{code}`

Le lien d'invitation d'un groupe : `groupId`. Jamais lu par les clients : un membre le demande à l'API.

## `disputeEvidence/{id}`

Pièce jointe d'un litige : `tournamentId`, `matchId`, `uploadedBy`, `name`, `type` (PNG, JPEG, WebP ou PDF), `size` (500 Ko maximum), `data` (contenu en base64), `at`. Gardée dans Firestore car le projet n'a pas de stockage de fichiers (Cloud Storage demande l'offre payante). Jamais lue par les clients : l'API la renvoie à l'admin et aux participants du match (`GET …/dispute/evidence`).

## `fileImports/{importId}`

Un import CSV/JSON : `tournamentId`, `by`, `at`, `format`, `summary` (aperçu), `undone`, et l'état d'avant (`before`, `addedParticipantIds`, `matchIdsBefore`) pour pouvoir l'annuler. Admins uniquement.
