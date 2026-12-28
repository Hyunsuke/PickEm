# Pronostics : barème, verrouillage et recalcul

Ce document décrit le **moteur de points** (`backend/src/predictions/`) : comment un pronostic est verrouillé, noté, recalculé, et comment on en tire les classements. Le moteur est fait de **fonctions pures** : elles ne lisent ni n'écrivent Firestore, ce qui les rend simples à tester (`backend/tests/predictions/`).

## Les deux modes de pronostic

| Mode                | Ce que le spectateur choisit                                           | Se ferme                              |
| ------------------- | ---------------------------------------------------------------------- | ------------------------------------- |
| **Match par match** | Le vainqueur d'un match, et en option le score exact (ex. 3-1)         | Au début du match                     |
| **Arbre complet**   | Un vainqueur pour **chaque** match d'une phase, avant qu'elle commence | Au début du premier match de la phase |

L'administrateur choisit le mode par tournoi ou par phase : match par match, arbre complet, ou les deux (`modes.ts`).

- Réglage dans le champ `predictions` du tournoi : `{ mode, phases: { [phaseId]: mode } }`. Sans réglage : match par match.
- L'arbre complet n'existe qu'en **élimination simple ou double**. Une autre phase reste toujours match par match.
- Le mode se fige **au lancement** : le changer ensuite annulerait des pronostics déjà faits. En mode arbre seul, les matchs reçoivent alors `bracketOnly: true`, ce qui évite de relire le tournoi à chaque vote.
- Les tournois importés de start.gg restent match par match : les liens entre leurs matchs ne sont pas importés.

## Arbre complet (`bracket.ts`)

Le spectateur choisit un vainqueur pour **chaque** match de la phase. `walkBracket` déroule l'arbre avec ses choix : les exempts avancent seuls, et un choix devenu impossible (l'affiche a changé) est ignoré. L'API refuse l'arbre s'il manque un vainqueur. Le site fait le même calcul (`frontend/src/lib/fullBracket.ts`) pour proposer les bons noms à chaque tour.

Chaque bon vainqueur rapporte `bracketPoints × multiplicateur du tour`, même si l'adversaire réel n'est pas celui prévu.

## Verrouillage (`lock.ts`)

- Un match se verrouille dès son heure de début (`startAt`) **ou** dès qu'il n'est plus `upcoming` (s'il démarre en avance).
- Au lancement, le 1er tour reprend l'heure de début du tournoi **seulement si elle est encore à venir**. Lancé à l'heure ou en retard, il n'a pas d'heure : ses pronostics restent ouverts jusqu'à l'appel du match.
- Une phase se verrouille dès que l'un de ses matchs l'est. `phaseLockAt` donne l'heure à afficher (« ferme dans 02:14 ») et à utiliser pour les notifications.
- **L'heure vient toujours du serveur.** L'API appelle `isMatchLocked(match, new Date())` avant d'enregistrer un pronostic et refuse après le début : une horloge de téléphone modifiée ne change rien.

## Barème (`rules.ts`)

| Réglage           | Défaut | Sens                                                           |
| ----------------- | ------ | -------------------------------------------------------------- |
| `winnerPoints`    | 10     | Bon vainqueur, mode match par match                            |
| `exactScoreBonus` | 5      | Bonus si le score exact est juste (duels uniquement)           |
| `bracketPoints`   | 10     | Chaque bon vainqueur, mode arbre complet                       |
| `roundGrowth`     | 2      | Multiplicateur à chaque tour d'un arbre (1 = points constants) |

**Points croissants dans l'arbre** : `points = base × roundGrowth^(tour - 1)`, uniquement en élimination simple ou double. Avec le barème par défaut, sur un arbre de 8 :

| Tour            | Bon vainqueur | Avec score exact |
| --------------- | ------------- | ---------------- |
| Quarts (tour 1) | 10            | 15               |
| Demies (tour 2) | 20            | 30               |
| Finale (tour 3) | 40            | 60               |

En poules et en ronde suisse, tous les tours valent la même chose. En double élimination, le tableau des perdants (tours négatifs) suit la même progression (`|tour|`).

`validateRules` vérifie un barème saisi par l'admin et renvoie, pour chaque champ invalide, un message avec la correction attendue (exigence d'accessibilité des formulaires).

## Notation d'un pronostic (`scoring.ts`)

Chaque pronostic sur un match prend l'un de ces états :

| État      | Quand                                        | Points                  |
| --------- | -------------------------------------------- | ----------------------- |
| `pending` | Match pas encore terminé                     | 0                       |
| `correct` | Bon vainqueur                                | Barème × multiplicateur |
| `wrong`   | Mauvais vainqueur, ou match nul              | 0                       |
| `void`    | Forfait, disqualification, ou match supprimé | 0, ni gagné ni perdu    |

Le score exact se lit **du point de vue du vainqueur** (3-1 = le vainqueur a gagné 3 manches à 1), quel que soit l'ordre des équipes dans le match. Il n'existe qu'en duel : en FFA, seul le vainqueur compte.

## Recalcul en cascade et historique

Le moteur ne fait jamais « +10 points » au fil de l'eau. Il **recalcule tout depuis les résultats actuels** : mêmes résultats = mêmes points, à chaque fois.

Quand un score est corrigé (litige tranché, synchronisation start.gg, import de fichier) :

```text
anciens résultats = scoreAll(pronostics, matchs avant correction)
nouveaux résultats = scoreAll(pronostics, matchs après correction)
changements = diffResults(anciens, nouveaux)   → une ligne d'historique par pronostic modifié
classements = computeStandings(nouveaux)
```

`diffResults` renvoie `{ predictionId, userId, before, after }` pour chaque pronostic dont les points ont changé. Ces lignes sont enregistrées dans l'historique des points : on garde la trace de chaque recalcul, comme le demande le sujet.

Ce recalcul est appelé par la fonction commune `onResultsChanged(tournamentId)` (voir [architecture.md](architecture.md#chaîne-de-traitement-dun-résultat)), après l'avancée de l'arbre.

## Classements (`standings.ts`)

- Tri : **points**, puis **scores exacts**, puis **bons vainqueurs**.
- Égalité parfaite = même rang, et le rang suivant est sauté (1, 1, 3).
- Classement **par tournoi** : les résultats d'un tournoi. **Général** et **par saison** : la somme des tournois concernés.
- **Saison** (`seasons.ts`) : de septembre à août, d'après la date de début du tournoi (en heure UTC).
- **Groupe d'amis** : les mêmes totaux, limités aux membres (`groupRows` dans `frontend/src/lib/groups.ts`). Un membre sans pronostic apparaît avec 0 point.

## Badges et titres (`badges.ts`)

Gagnés quand un tournoi se termine, et recalculés si un score est corrigé ensuite. Du plus au moins prestigieux :

| Badge                  | Condition                                                      |
| ---------------------- | -------------------------------------------------------------- |
| Oracle                 | Un arbre complet pronostiqué sans aucune erreur                |
| Meilleur pronostiqueur | Premier du classement d'un tournoi (au moins 3 pronostiqueurs) |
| Inarrêtable            | 10 bons pronostics d'affilée                                   |
| Sur le podium          | 2e ou 3e du classement d'un tournoi                            |
| En série               | 5 bons pronostics d'affilée                                    |
| Œil de lynx            | 3 scores exacts dans le même tournoi                           |

Le badge le plus prestigieux d'un joueur devient son **titre**, affiché à côté de son pseudo.

## Groupes d'amis (`backend/src/groups/`)

- Un groupe est **privé** : seuls ses membres le lisent. On le rejoint avec un lien d'invitation (`groupInvites/{code}`, jamais lisible par les clients).
- 50 membres par groupe et 20 groupes par personne au plus.
- Retirer un membre change le lien, sinon il pourrait revenir. Si le propriétaire part, un autre membre le remplace ; au départ du dernier, le groupe est supprimé.
- **Pronostics des amis** : `GET /groups/:id/predictions/:tournamentId` ne renvoie que ceux des matchs verrouillés (et les arbres des phases verrouillées), avec l'horloge du serveur.

## Répartition du public (`crowd.ts`)

`crowdSplit(pronostics, matchId)` donne, pour chaque participant, le nombre de votes et un pourcentage entier (« 72 % voient Kestrel gagner »). Les arrondis sont répartis pour que la somme fasse toujours 100 %.

## Stockage et API (`store.ts`, `routes.ts`)

Le moteur ci-dessus est branché sur Firestore et l'API. Détail des champs dans [modele-donnees.md](modele-donnees.md).

| Données                                      | Où                                                                                           | Lecture client                                                                                                                                                   |
| -------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pronostic                                    | `predictions/{tournamentId}_{userId}_{matchId}`                                              | Ses propres pronostics uniquement. Hors de `tournaments/{id}`, car tout ce qui est dessous est public : les pronostics des autres restent cachés avant le match. |
| Arbre complet                                | `predictions/{tournamentId}_{userId}_bracket_{phaseId}`                                      | Le sien uniquement                                                                                                                                               |
| Groupe d'amis                                | `groups/{id}`                                                                                | Ses membres                                                                                                                                                      |
| Répartition du public                        | `tournaments/{id}/crowd/{matchId}`                                                           | Publique                                                                                                                                                         |
| Classement du tournoi (pronostics + Pick'em) | `tournaments/{id}/live/standings` : top 20 avec pseudos, et `totals` de chaque pronostiqueur | Public                                                                                                                                                           |
| Classements général et par saison            | `leaderboard/general`, `leaderboard/season_{saison}` : top 20 et `totals`                    | Public                                                                                                                                                           |
| Historique des points                        | `pointsHistory/{id}`                                                                         | Ses propres lignes                                                                                                                                               |
| Barème                                       | champ `scoring` du tournoi                                                                   | Public                                                                                                                                                           |

- **Pronostiquer** : `PUT /tournaments/:id/predictions/:matchId { winnerId, score? }`, tout utilisateur connecté. `isMatchLocked(match, new Date())` est appelé avec l'horloge du serveur. Seul le match concerné est lu, pour tenir des milliers de votes simultanés.
- **Arbre complet** : `PUT /tournaments/:id/predictions/brackets/:phaseId { picks }`, refusé dès que la phase est verrouillée. Les arbres sont gardés en mémoire (`bracketCache`), car ils ne changent plus une fois la phase commencée.
- **Mode** : `PUT /tournaments/:id/predictions/modes { mode, phases }` (admin), avant le lancement.
- **Répartition du public** : recalculée au plus une fois par seconde et par match (`scheduleCrowd`), pas à chaque vote.
- **Barème** : `PUT /tournaments/:id/predictions/scoring` (admin), vérifié par `validateRules`. Les points déjà gagnés sont recalculés par `onResultsChanged`, dans la même file que les résultats (deux recalculs en même temps fausseraient les totaux mis à jour par différence).
- **Points et classements** : `resolvePredictions(tournamentId)` est l'étape 3 de `onResultsChanged`. Elle note avec `scoreAll` les pronostics **des matchs qui ont changé** (signature du match : statut, vainqueur, scores, barème), met à jour les totaux par différence, n'écrit que les pronostics qui changent, ajoute une ligne à `pointsHistory` quand un pronostic **déjà noté** change de points (correction de score), puis calcule le classement du tournoi avec `rankRows` (pronostics + réponses aux Pick'em, relues seulement quand le tournoi est terminé), et le classement général avec `rankRows` (somme des `totals` de tous les tournois).
- **Coût** : un résultat ne relit que les pronostics du match concerné (et des matchs que la correction a modifiés), le tournoi et son classement. Avant cette optimisation, chaque résultat relisait tous les pronostics et réponses : environ 20 000 lectures pour un tournoi de démo de 32 matchs, soit une bonne partie du quota gratuit quotidien. Voir [tests-de-charge.md](tests-de-charge.md).

## Limites

- Pas d'arbre complet sur un tournoi importé (voir plus haut).
- Taille des documents de classement au-delà d'environ 1 000 pronostiqueurs : voir [temps-reel.md](temps-reel.md#délais-et-limites).
