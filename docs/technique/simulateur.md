# Simulateur

Le simulateur génère joueurs et spectateurs fictifs, crée des tournois internes et les joue de bout en bout, en accéléré ou en temps réel. Il sert à la démo et aux tests de charge.

Code : [`backend/src/simulator/`](../../backend/src/simulator/) et les commandes de [`backend/src/scripts/`](../../backend/src/scripts/).

## Principe

- **Tout passe par l'API**, comme pour de vrais utilisateurs : l'admin crée le tournoi et saisit les résultats, les joueurs s'inscrivent, les spectateurs répondent aux Pick'em. Le simulateur teste donc la vraie chaîne (permissions, validation, `onResultsChanged`, Pick'em…). Seule la lecture de l'état du tournoi se fait directement dans Firestore, comme le web.
- **L'API doit tourner** (`cd backend && npm run dev`). Une seule API à la fois : c'est elle qui garantit un seul recalcul à la fois par tournoi.
- **Comptes générés** : uid `sim-admin-0001`, `sim-player-0001`, `sim-spectator-0001`…, e-mail en `@simulation.invalid`, pseudo inventé (`RenardRapide1`…). Aucune donnée personnelle réelle. Ils sont créés une fois puis réutilisés. Le simulateur obtient leur jeton Firebase comme après une connexion (jeton personnalisé échangé auprès de Firebase Authentication, avec la clé web publique `FIREBASE_WEB_API_KEY`).
- **Jeu fictif** « Arène Fictive (simulation) » : personnages inventés et kills, créé automatiquement la première fois.

## Résultats réalistes ([`play.ts`](../../backend/src/simulator/play.ts), fonctions pures testées)

- Chaque joueur a un **niveau caché** (loi normale autour de 1500). Probabilité de gagner une manche : formule Elo, `1 / (1 + 10^((niveau B − niveau A) / 400))`. Le favori gagne plus souvent, mais pas toujours.
- **Duel** : manches jouées une à une jusqu'à ce qu'un joueur en gagne assez pour le BO.
- **Statistiques de manche** : chaque joueur a deux personnages favoris (70 % le premier, 20 % le second, 10 % un autre) ; ses kills dépendent du niveau et de la victoire.
- **Équipes** (`--team-size 3`) : un capitaine crée l'équipe, les autres la rejoignent avec son lien d'invitation. L'équipe a son propre niveau caché, comme un joueur.
- **Arbre complet** (`--mode bracket` ou `both`) : chaque spectateur remplit un arbre plausible avant le premier match.
- **FFA** : classement selon le niveau, avec une part de hasard.
- **Spectateurs** : réponses plausibles aux Pick'em, et **pronostic de chaque match juste avant qu'il soit appelé** (plutôt le favori, un sur deux tente le score exact). Ils ont un pseudo inventé et apparaissent dans les classements de pronostiqueurs.
- Hasard **reproductible** : une graine donne toujours les mêmes résultats.

## Commandes (dans `backend/`, API lancée)

| Commande                           | Effet                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run simulate`                 | Un tournoi simulé. Options : `--format` (`single_elimination`, `double_elimination`, `round_robin`, `swiss`, `ffa` ; défaut double élimination), `--players 16` (nombre d'équipes avec `--team-size`), `--team-size 1`, `--mode` (`match`, `bracket`, `both`), `--spectators 20`, `--speed fast` ou `live`, `--start-in 5` (minutes avant le début), `--window 60` (temps réel : secondes d'ouverture des pronostics de chaque match). |
| `npm run simulate -- --speed live` | **Temps réel**, pour une démo : le tournoi commence dans 5 minutes (le public répond aux Pick'em pendant ce temps). Chaque match prêt reste ensuite **ouvert aux pronostics pendant 60 s** (le jury a le temps de voter), puis il est appelé et dure 1 à 2 minutes.                                                                                                                                                                    |
| `npm run simulate:demo`            | Les **4 tournois internes de la démo** : ronde suisse, double élimination, FFA (16 joueurs), équipes de 3 (8 équipes, avec arbres complets) ; 20 spectateurs et Pick'em résolus. Relancer ne crée pas de doublons.                                                                                                                                                                                                                     |
| `npm run simulate:load`            | **Test de charge** (voir [tests-de-charge.md](tests-de-charge.md)).                                                                                                                                                                                                                                                                                                                                                                    |

Déroulé d'une simulation : comptes → tournoi et étapes → inscriptions → Pick'em (toutes les questions disponibles, closes au début) → réponses des spectateurs → lancement → pour chaque match prêt : pronostics des spectateurs, appel du match, résultat (les matchs prêts en parallèle) jusqu'à la fin du tournoi.

## Nettoyer

`npm run simulate:clean` supprime les tournois « [Simulation] », « [Test de charge] », « [Audit] » et les tournois de démo inachevés, avec leurs pronostics, réponses et pièces jointes (le journal d'audit est gardé). Options : `--demo` supprime aussi les tournois de démo terminés (avant un nouveau `simulate:demo`), `--accounts` supprime les comptes simulés (recréés à la prochaine simulation) ; leurs pronostics et réponses dans un tournoi qui n'est pas un tournoi de test (cas qui n'arrive pas avec le simulateur) restent en base.

`simulate:demo` supprime de lui-même un tournoi de démo inachevé (simulation interrompue) au lieu d'en créer un doublon. En temps réel, les comptes simulés sont reconnectés quand leur jeton (valable une heure) expire. Les spectateurs simulés ne pronostiquent que les matchs encore ouverts (heure prévue pas encore passée).

## Limites

- Une simulation interrompue laisse un tournoi inachevé : le supprimer depuis l'administration s'il n'est pas lancé.
- Quotas gratuits de Firestore (20 000 écritures et 50 000 lectures par jour, partagés par l'équipe) : une simulation de 16 joueurs coûte quelques milliers de lectures ; adapter la taille des tests de charge.
