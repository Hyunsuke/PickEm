# Pronostics : barème, verrouillage et recalcul

Ce document décrit le **moteur de points** (`backend/src/predictions/`) : comment un pronostic est verrouillé, noté, recalculé, et comment on en tire les classements. Le moteur est fait de **fonctions pures** : elles ne lisent ni n'écrivent Firestore, ce qui les rend simples à tester (`backend/tests/predictions/`).

## Les deux modes de pronostic

| Mode                | Ce que le spectateur choisit                                           | Se ferme                              |
| ------------------- | ---------------------------------------------------------------------- | ------------------------------------- |
| **Match par match** | Le vainqueur d'un match, et en option le score exact (ex. 3-1)         | Au début du match                     |
| **Arbre complet**   | Un vainqueur pour **chaque** match d'une phase, avant qu'elle commence | Au début du premier match de la phase |

L'administrateur choisit le mode par tournoi ou par phase : match par match, arbre complet, ou les deux.

## Verrouillage (`lock.ts`)

- Un match se verrouille dès son heure de début (`startAt`) **ou** dès qu'il n'est plus `upcoming` (s'il démarre en avance).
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

Ce recalcul sera appelé par la fonction commune `onResultsChanged(tournamentId)` (voir `architecture.md`), après l'avancée de l'arbre.

## Classements (`standings.ts`)

- Tri : **points**, puis **scores exacts**, puis **bons vainqueurs**.
- Égalité parfaite = même rang, et le rang suivant est sauté (1, 1, 3).
- `computeStandings(résultats, membres)` donne le classement d'un **groupe d'amis** : même calcul, limité aux membres. Un membre sans pronostic apparaît avec 0 point.
- Classement par tournoi = les résultats d'un tournoi. Par saison ou général = les résultats de tous les tournois concernés, additionnés par la même fonction.

## Répartition du public (`crowd.ts`)

`crowdSplit(pronostics, matchId)` donne, pour chaque participant, le nombre de votes et un pourcentage entier (« 72 % voient Kestrel gagner »). Les arrondis sont répartis pour que la somme fasse toujours 100 %.

## Données Firestore prévues (à valider avec l'équipe)

Ces collections seront ajoutées à `modele-donnees.md` avec l'API des pronostics.

| Collection                                    | Contenu                                                                                            | Lecture client                                                                   |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `tournaments/{id}/predictions/{predictionId}` | `userId`, `kind`, `matchId` ou `phaseId`, `winnerId`, `score` ou `picks`, `createdAt`, `updatedAt` | Non : via l'API (les pronostics des amis ne sont visibles qu'après verrouillage) |
| `tournaments/{id}/crowd/{matchId}`            | Répartition du public, mise à jour par l'API                                                       | Oui (temps réel)                                                                 |
| `tournaments/{id}/standings/{userId}`         | Ligne de classement du tournoi                                                                     | Oui (temps réel)                                                                 |
| `pointsHistory/{entryId}`                     | `predictionId`, `userId`, `tournamentId`, `before`, `after`, `reason`, `at`                        | Oui, ses propres lignes                                                          |
| `groups/{groupId}`                            | `name`, `ownerId`, `memberIds`, `inviteCode`                                                       | Membres uniquement                                                               |
| `tournaments/{id}` (champ `scoring`)          | Barème et mode de pronostic (`match`, `bracket`, `both`), par tournoi ou par phase                 | Oui                                                                              |
