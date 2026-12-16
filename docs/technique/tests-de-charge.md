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

## Limites et suite

- **Pronostics** : le scénario « des milliers de spectateurs qui pronostiquent pendant un même match » sera mesuré de la même façon quand l'API de pronostics existera (partie 3), ainsi que le délai de mise à jour des classements.
- Quotas gratuits de Firestore (20 000 écritures par jour) : un test à N spectateurs coûte environ 2 × N écritures (réponses, puis correction).
- Mesures sur une machine de développement ; l'hébergement final changera les chiffres (à refaire une fois la plateforme déployée).
