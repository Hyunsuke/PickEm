# Formats de tournoi et moteur d'arbres

Ce document décrit le **moteur des tournois internes** (`backend/src/tournaments/engine/`) : comment un tournoi enchaîne ses étapes, comment les arbres sont générés, comment les résultats les font avancer et comment une correction est recalculée. Le moteur est fait de **fonctions pures** : il ne lit ni n'écrit Firestore. Tests : `backend/tests/tournaments/elimination.test.ts` et `groups.test.ts`.

## Vue d'ensemble

```text
Lancement (POST /tournaments/:id/start)
  → seeds de la première étape (manuels ou tirés au sort)
  → génération de TOUTES les étapes (les étapes suivantes reçoivent des places « 1er de la poule A »…)

Chaque résultat (saisie, double confirmation, litige, forfait, import de fichier)
  → onResultsChanged(tournamentId)
      → refreshTournament : resolveTournament(phases, matchs, participants)
          → qui occupe chaque place ? exempts ? forfaits des disqualifiés ?
          → ronde suisse suivante si la ronde est finie
          → statut des étapes, classements en direct, classement final
      → seuls les documents modifiés sont réécrits
```

| Fichier                  | Rôle                                                                                          |
| ------------------------ | --------------------------------------------------------------------------------------------- |
| `engine/types.ts`        | Types (`EngineMatch`, `PhaseSettings`, `SlotSource`…), réglages par défaut.                   |
| `engine/seeding.ts`      | Ordre des seeds dans un arbre, seeding manuel ou tirage reproductible.                        |
| `engine/elimination.ts`  | Élimination simple et double, avec exempts.                                                   |
| `engine/groups.ts`       | Poules (round robin), ronde suisse, FFA.                                                      |
| `engine/standings.ts`    | Classement d'une poule / suisse / FFA, avec départage.                                        |
| `engine/progress.ts`     | Avancement de l'arbre, recalcul en cascade, statut des étapes, classement final.              |
| `engine/index.ts`        | `generatePhase`, `directEntrants`, `qualifiedEntrants`.                                       |
| `tournaments/results.ts` | Validation d'un résultat (BO, format, statistiques du jeu) : `recordResult`, `recordForfeit`. |
| `tournaments/store.ts`   | Lecture du tournoi dans Firestore et `refreshTournament`.                                     |

## Le principe : des places avec une origine

Chaque place (`slot`) d'un match sait **d'où vient son occupant** (`slot.source`) :

| Source                                        | Exemple                                       |
| --------------------------------------------- | --------------------------------------------- |
| `null`                                        | Placé au lancement (seed 1 contre seed 8).    |
| `{ type: 'winner', matchId }`                 | Vainqueur du quart de finale 1.               |
| `{ type: 'loser', matchId }`                  | Perdant de la demi-finale 2 (descend en bas). |
| `{ type: 'qualified', phaseId, group, rank }` | 2e de la poule B.                             |

`resolveTournament` ne fait jamais « le vainqueur monte d'un cran » au fil de l'eau : à chaque appel, il **repart des résultats enregistrés** et recalcule l'occupant de chaque place, match après match (ordre topologique). Mêmes résultats = même arbre, à chaque fois.

## Recalcul en cascade

Quand un score est corrigé (litige tranché, correction de l'admin, import de fichier) :

1. Le match corrigé a un nouveau vainqueur.
2. Au recalcul, la place « vainqueur de ce match » change d'occupant.
3. Si le match suivant avait déjà un résultat, **ce résultat est effacé** (l'affiche n'est plus la même) : le match revient à « à venir », et ainsi de suite plus loin dans l'arbre.
4. Les matchs effacés sont renvoyés dans `invalidated` et notés dans le journal d'audit (`result_invalidated`) ; la correction elle-même est notée `score_correction`.
5. Les qualifiés d'une étape suivante sont recalculés de la même façon : une correction en poule peut changer les qualifiés de l'arbre final.
6. Le classement final n'existe que quand toutes les étapes sont terminées : une correction le retire jusqu'à ce que les matchs effacés soient rejoués.

Le recalcul des **points des spectateurs** est fait par le moteur de pronostics, branché dans la même chaîne (`onResultsChanged`).

## Seeding

- **Manuel** : l'admin saisit les seeds (page « Participants »). Les participants sans seed passent après, par ordre d'inscription.
- **Automatique** : tirage au sort **reproductible** (graine = id de l'étape) : relancer le calcul donne le même tirage.
- Dans un arbre, les seeds sont placés pour que les meilleurs se rencontrent le plus tard possible : pour 8, `1-8, 4-5, 2-7, 3-6` (`seedOrder`).

## Élimination simple

- Taille de l'arbre : puissance de 2 supérieure (5 joueurs → arbre de 8).
- **Exempts** : les places vides du premier tour reviennent aux meilleurs seeds (seed 1 contre la place 8, vide). Un match avec un seul participant est terminé d'office (`bye: true`), son participant est qualifié. Un match sans participant ne qualifie personne.
- Noms des tours : Finale, Demi-finales, Quarts de finale, Huitièmes de finale, puis « Tour n ».
- Classement final : vainqueur 1er, finaliste 2e, demi-finalistes 3es ex æquo, quart-de-finalistes 5es…

## Double élimination

Même convention que start.gg : **tours positifs = tableau principal, tours négatifs = tableau des perdants**.

```text
Arbre de 8 (k = 3 tours en haut)
Haut :  tour 1 (4 matchs) → tour 2 (2) → tour 3 (1, finale du haut)
Bas  :  tour -1 : perdants du tour 1 entre eux (2 matchs)
        tour -2 : survivants du bas contre perdants du tour 2 du haut (2)
        tour -3 : le bas se réduit de moitié (1)
        tour -4 : survivant du bas contre perdant de la finale du haut (1, finale du bas)
Grande finale (tour 4) : vainqueur du haut contre vainqueur du bas
Revanche (tour 5)      : seulement si le vainqueur du bas gagne la grande finale
```

- Le bas a `2 × (k − 1)` tours. L'ordre des perdants qui descendent est **inversé un tour sur deux** pour éviter de rejouer tout de suite un match du haut.
- Revanche (`grandFinalReset`, activée par défaut) : si le joueur venu du haut gagne la grande finale, la revanche est marquée `skipped` (pas jouée, pas de pronostic). Une correction de la grande finale peut la rendre nécessaire ou inutile.
- Classement final : vainqueur, finaliste, puis tour par tour du bas en remontant (perdant de la finale du bas 3e, etc.). Chaque participant perd au plus deux fois (vérifié par les tests).

## Poules (round robin)

- Répartition en **serpentin** : avec 2 poules, seeds 1→A, 2→B, 3→B, 4→A, 5→A… Les poules sont nommées A, B, C…
- Méthode du cercle : chaque participant joue une fois par journée ; nombre impair → un participant au repos par journée.
- Barème réglable (`points.win / draw / loss`, défaut 3 / 1 / 0). **Match nul autorisé** en poules et en suisse (scores égaux, `winnerId = null`).

## Ronde suisse

- Ronde 1 : moitié haute contre moitié basse (1 contre n/2+1, 2 contre n/2+2…).
- Rondes suivantes, générées **quand la ronde précédente est entièrement terminée** : on classe les participants (points, puis départage), puis on apparie le mieux classé avec l'adversaire le plus proche **qu'il n'a pas encore affronté** (recherche avec retour arrière). Si aucun appariement sans revanche n'existe, la revanche est autorisée en dernier recours.
- Nombre impair : le dernier du classement **qui n'a pas encore été exempt** reçoit l'exemption, comptée comme une victoire sans manche.
- Nombre de rondes : `swissRounds`, ou ⌈log2(n)⌉ par défaut.
- Limite connue : une correction dans une ronde déjà suivie d'une autre met à jour les points et le classement, mais ne refait pas les appariements des rondes déjà générées.

## FFA (chacun pour soi)

- Plusieurs participants par match. Résultat = **ordre d'arrivée** ; chacun marque `placementPoints[place − 1]` (défaut 10, 7, 5, 4, 3, 2, 1, puis 0).
- `lobbySize` : participants par match (vide = tous ensemble). Toutes les manches (`ffaRounds`) sont générées au lancement ; d'une manche à l'autre, les groupes sont **mélangés** pour que chacun croise des adversaires différents.
- Classement : total des points ; départage selon les règles choisies, puis le seed.

## Départage

Critère principal : les points. Puis, dans l'ordre choisi par l'admin :

| Règle             | Calcul                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------- |
| `head_to_head`    | Points marqués **uniquement dans les matchs entre les participants à égalité**.             |
| `game_difference` | Manches gagnées − manches perdues.                                                          |
| `games_won`       | Manches gagnées.                                                                            |
| `buchholz`        | Somme des points des adversaires rencontrés (ronde suisse surtout).                         |
| `seed`            | Meilleur seed. **Toujours appliqué en dernier recours** : il n'y a jamais d'égalité finale. |

Le départage est **récursif** : on sépare le groupe à égalité avec le premier critère, puis chaque sous-groupe encore à égalité avec les critères suivants.

## Qualifications entre étapes

Une étape suivante a une `qualification` : `fromPhaseId` (une étape **avec classement** : poules, suisse ou FFA), `perGroup` (qualifiés par poule, ou au total sans poules) et `pairing` :

- `cross` (2 qualifiés par poule, nombre pair de poules) : **1er de A contre 2e de B, 1er de B contre 2e de A**, 1er de C contre 2e de D… Les premiers de poule sont dans des moitiés d'arbre différentes.
- `standard` : tous les 1ers (seeds 1…), puis tous les 2es en serpentin, etc.

Les places de l'étape suivante existent dès le lancement (« 2e de la poule B ») ; leur occupant est connu **quand la poule d'origine est entièrement terminée**. Les éliminés d'une étape sont classés après tous les participants de l'étape suivante, dans l'ordre de leur rang.

## BO, résultats et forfaits

- `bestOf` par étape, et `bestOfByRound` pour un tour particulier (`{ "3": 5 }` : finale d'un arbre de 8 en BO5 ; tours négatifs = bas).
- Un score est **en manches gagnées**. En BO3, le vainqueur a 2 manches (`2-0` ou `2-1`) ; en BO1, n'importe quel score avec un vainqueur (utile pour des buts).
- Les **statistiques de manche** (personnage, carte, kills, MVP…) sont vérifiées avec la définition du jeu : clé déclarée, type, valeur de la liste.
- **Forfait / retard** : les autres participants gagnent (`forfeit: true`, scores vides). **Disqualification** : le participant passe `disqualified` et perd par forfait tous ses matchs non joués, au fur et à mesure qu'il y arrive.

## Ajouter un format

1. Ajouter sa valeur à `PhaseFormat` (`backend/src/connectors/types.ts`) et à `phaseSchema` (`model.ts`).
2. Écrire sa génération dans `engine/` : une fonction `(phaseId, entrants, settings) → EngineMatch[]`, dont les places utilisent `source` pour tout ce qui dépend d'un autre résultat.
3. L'ajouter au `switch` de `generatePhase` (`engine/index.ts`).
4. Si le format a un classement, le traiter dans `finalPlacements` (`progress.ts`) ; s'il génère des matchs au fil de l'eau (comme la suisse), l'ajouter dans `resolveTournament`.
5. Ajouter des tests dans `backend/tests/tournaments/`, le libellé dans `FORMAT_LABELS` (`frontend/src/lib/types.ts`) et une section dans ce document.

Lancer un seul fichier de tests : `cd backend && npx vitest run tests/tournaments/groups.test.ts`.
