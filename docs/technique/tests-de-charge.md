# Tests de charge

Mesures faites avec le simulateur : `cd backend && npm run simulate:load -- --spectators N --concurrency C` (l'API doit tourner).

## Scénario

1. N spectateurs générés se connectent (comptes réutilisés d'un test à l'autre).
2. Un tournoi de 8 joueurs (élimination simple, sur invitation pour ne pas être listé) est créé avec un Pick'em « Combien de forfaits ? ».
3. **Les N spectateurs répondent en même temps** (au plus C requêtes en vol) : on mesure le temps de réponse de l'API et les erreurs.
4. Le tournoi est joué : on mesure la durée de chaque saisie de résultat. Elle inclut **toute la chaîne de mise à jour** (`onResultsChanged` : avancement de l'arbre, puis Pick'em). Le dernier résultat termine le tournoi et **corrige les N réponses** : c'est le délai de mise à jour le plus long.

Les clients (web, mobile, dashboard) lisent Firestore en temps réel : un changement est visible dès que la requête est terminée (en général moins d'une seconde de plus pour la diffusion).

## Résultats (2026-12-16)

Environnement : API lancée en local (Node 24, Intel Core i7-9750H), base Firestore du projet (offre gratuite), un seul processus.

| Spectateurs (requêtes simultanées) | Erreurs | Temps de réponse : médiane / 95e centile / max | Débit          | Saisie d'un résultat : médiane / max | Dernier résultat (fin + correction de toutes les réponses) |
| ---------------------------------- | ------- | ---------------------------------------------- | -------------- | ------------------------------------ | ---------------------------------------------------------- |
| 1000 (200)                         | 0       | 460 ms / 896 ms / 1,7 s                        | 365 réponses/s | 397 ms / 1,1 s                       | 1,1 s                                                      |
| 2500 (250)                         | 0       | 429 ms / 638 ms / 4,7 s                        | 470 réponses/s | 363 ms / 1,5 s                       | 1,5 s                                                      |

## Lecture

- **2500 spectateurs qui répondent dans la même minute** : aucune erreur, réponse en moins d'une seconde pour 95 % d'entre eux.
- **Délai de mise à jour après un résultat** : environ 0,4 s en temps normal, 1,5 s pour le résultat qui termine le tournoi et corrige 2500 réponses.
- Le temps de réponse vient surtout des allers-retours vers Firestore (une lecture de la question, une écriture de la réponse). Répondre ne relit pas tout le tournoi : seulement les participants, et seulement pour une question sur un participant.

## Pronostics pendant un match (2026-12-17, remesuré le 2026-12-19)

Scénario : tournoi de 4 joueurs (3 matchs). Avant chaque match, **les N spectateurs pronostiquent le même match en même temps**. Chaque résultat note les N pronostics, puis met à jour le classement du tournoi et le général.

| Spectateurs (requêtes simultanées) | Erreurs | Pronostic : médiane / 95e centile / max | Mise à jour des classements après un résultat : médiane / max |
| ---------------------------------- | ------- | --------------------------------------- | ------------------------------------------------------------- |
| 500 (200), 17/12                   | 0       | 454 ms / 1,2 s / 1,9 s                  | 3,7 s / 4,3 s                                                 |
| 500 (200), 19/12                   | 0       | 479 ms / 1,9 s / 2,4 s                  | 2,7 s / 4,6 s                                                 |

- Les pronostics tiennent la charge : 500 votes simultanés sur un match, aucune erreur, 95 % en moins de 1,2 s. La répartition du public n'est recalculée qu'une fois par seconde, quel que soit le nombre de votes.
- Le 17/12, chaque résultat relisait **tous** les pronostics du tournoi. Depuis, seuls les pronostics du match concerné sont relus et les totaux sont mis à jour par différence (mesure du 19/12). Le gain porte surtout sur le **quota** : les lectures par résultat ne dépendent plus du nombre de matchs déjà joués. Le délai médian passe de 3,7 s à 2,7 s. Il reste dominé par la relecture et la réécriture des 500 pronostics du match. Le maximum (4,6 s) est le dernier résultat, qui termine aussi le tournoi et corrige les 500 réponses au Pick'em.
- Les réponses au Pick'em (500) restent rapides : médiane 321 ms, 95e centile 1,5 s.

## Limites et suite

- **Quotas** : l'offre gratuite de Firestore autorise 50 000 lectures et 20 000 écritures par jour, pour toute l'équipe. Un test à N spectateurs et M matchs coûte environ N × M lectures et 2 × N × M écritures (depuis le 17/12 ; avant, chaque résultat relisait tous les pronostics du tournoi). Les tests de charge du 16 et du 17 décembre ont épuisé le quota de lectures du jour : **ne pas dépasser 500 spectateurs** sur le projet partagé, ou utiliser un projet Firebase séparé (ou l'offre payante) pour monter plus haut.
- Pour des milliers de spectateurs : le coût d'un résultat est maintenant proportionnel aux pronostics **de ce match** (N lectures et N écritures). Au-delà, il faudrait passer à l'offre payante ou à un projet Firebase séparé pour mesurer sans épuiser le quota.
- Quotas gratuits de Firestore (20 000 écritures par jour) : un test à N spectateurs coûte environ 2 × N écritures (réponses, puis correction).
- Mesures sur une machine de développement ; l'hébergement final changera les chiffres (à refaire une fois la plateforme déployée).
