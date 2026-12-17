# Pick'em

Questions sur tout un tournoi (« Quel personnage sera le plus joué ? », « Qui composera le top 8 ? »…), posées par un admin, auxquelles tout utilisateur connecté répond avant la clôture. Elles sont résolues automatiquement à la fin du tournoi, pour un tournoi interne comme pour un tournoi importé (start.gg).

Code : [`backend/src/pickems/`](../../backend/src/pickems/). Le moteur (`engine.ts`) est en fonctions pures, testé dans `backend/tests/pickems/engine.test.ts`.

## Modèles de questions

Une question n'est **proposée** que si on saura la résoudre avec les données du tournoi (`availableQuestions`). Si, à la fin, une donnée attendue manque malgré tout, la question est **annulée** : réponses `void`, 0 point, et ceux qui ont répondu reçoivent une notification.

| Id                              | Catégorie du sujet              | Réponse attendue | Proposée si…                                                                                | Bonne réponse                                                     | Annulée si…                        |
| ------------------------------- | ------------------------------- | ---------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------- |
| `most_picked-<stat>`            | Le plus choisi                  | une valeur       | statistique « liste » déclarée pour le jeu, ou trouvée dans les données (personnage, carte) | la valeur la plus relevée sur tout le tournoi (égalités : toutes) | aucune valeur relevée              |
| `top_stat-<stat>`               | Le meilleur sur une statistique | un participant   | statistique nombre ou oui/non (kills, buts, MVP…)                                           | le plus gros total (égalités : tous)                              | aucune valeur relevée              |
| `count-forfeits`                | Un total ou un nombre           | un nombre        | toujours                                                                                    | nombre de matchs perdus par forfait                               | —                                  |
| `count-deciding_matches`        | Un total ou un nombre           | un nombre        | au moins une étape en duel                                                                  | matchs gagnés d'une seule manche (2-1, 3-2…)                      | aucun score de match               |
| `count-final_stat_total-<stat>` | Un total ou un nombre           | un nombre        | statistique nombre et dernière étape à élimination                                          | total de la statistique pendant la finale                         | pas de finale, ou stat non relevée |
| `winner`                        | Classement                      | un participant   | au moins 2 participants                                                                     | 1er du classement final                                           | pas de classement final            |
| `top_n-4`, `top_n-8`            | Classement                      | N participants   | plus de N participants                                                                      | composition du top N ; **points au prorata** des bien placés      | pas de classement final            |
| `biggest_upset`                 | Classement                      | un participant   | seeds connus, au moins 4 participants                                                       | plus grand écart seed − classement final                          | seeds ou classement absents        |
| `final_sweep`                   | Oui / non                       | oui / non        | dernière étape à élimination                                                                | la finale est gagnée sans perdre de manche                        | score de la finale absent          |
| `low_seed_top4-8`               | Oui / non                       | oui / non        | seeds connus, plus de 8 participants                                                        | un participant au-delà du seed 8 finit dans le top 4              | seeds ou classement absents        |

**La finale** (`finalMatch`) : le dernier match joué du tableau principal de la dernière étape, si c'est une élimination. En double élimination, la revanche de la grande finale si elle a été jouée.

**Réponse libre** : une statistique trouvée seulement dans les données d'un import (personnage, carte) n'a pas de liste complète des valeurs possibles. Sa question « le plus joué » accepte donc une **valeur libre** (`open: true`), les valeurs déjà vues n'étant que des suggestions ; la correction ignore majuscules, accents et espaces.

**Statistiques** : celles déclarées pour le jeu (`games/{gameId}.stats`) pour un tournoi interne ; pour un import, celles trouvées dans les manches (`character` pour start.gg, `map` pour les cartes), avec les valeurs déjà observées comme choix.

## Barème et points

- Chaque question a ses **points** (choisis par l'admin) et sa **date de clôture**, qui doit être **dans le futur** (une question déjà close est refusée).
- Résultat d'une réponse, avec le même vocabulaire que le moteur de pronostics : `pending` (pas encore résolue), `correct`, `wrong`, `void` (question annulée).
- Bonne réponse : tous les points. Égalité : toutes les valeurs à égalité sont justes. Top N : `points × bien placés / N`, arrondi.
- Les points des Pick'em sont dans `pickemAnswers` (`outcome`, `points`) : les classements de pronostiqueurs les additionnent aux points des pronostics.

## Résolution et recalcul

- `resolvePickems(tournamentId)` est l'étape 2 de [`onResultsChanged`](../../backend/src/results/onResultsChanged.ts) : elle tourne après chaque saisie, correction, litige, forfait, import de fichier et synchro start.gg.
- Tant que le tournoi n'est pas terminé, rien ne se passe (seul son statut est lu). Si une correction le fait repasser « en cours », les questions déjà résolues ou annulées redeviennent **en attente**, sans bonne réponse ni points. Ensuite, **tout est recalculé à chaque appel** : une correction de score après la fin met à jour la bonne réponse, les points de chacun et le taux de réussite.
- Journal d'audit : `pickem_created`, `pickem_resolved` (avec la bonne réponse avant/après en cas de correction), `pickem_cancelled`.

## Réponses

- `PUT /tournaments/:id/pickems/:questionId/answer` : tout utilisateur connecté (spectateur, joueur, admin), modifiable jusqu'à la clôture.
- **Clôture vérifiée sur l'horloge du serveur** ; l'affichage côté web ne sert qu'à informer.
- Réponse vérifiée selon la question : valeur de la liste, participant encore en lice, exactement N participants différents, entier positif, oui/non.

## Ajouter un modèle de question

1. `engine.ts` : ajouter le nom dans `Template` et sa catégorie dans `CATEGORIES`.
2. `availableQuestions` : le proposer seulement si les données le permettent.
3. `resolveQuestion` : calculer la bonne réponse, ou `cancelled(raison)` si une donnée manque.
4. Tests dans `backend/tests/pickems/engine.test.ts`, **y compris le cas de donnée manquante**.
5. Ce document (tableau des modèles).

Le stockage, les routes, la résolution automatique et les pages web n'ont pas à changer.
