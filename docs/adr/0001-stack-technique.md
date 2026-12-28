# 0001 — Stack technique

- **Statut** : acceptée
- **Date** : 2026-11-15 (écrite le 2026-12-17)

## Contexte

Le sujet laisse la stack libre, à condition de la justifier. Il faut : un site web, une API, une base de données avec des mises à jour **en temps réel** (arbres, scores, classements, dashboard), des comptes avec trois rôles, une application mobile (décidée à part), des tests et une CI.

Contraintes de l'équipe : trois personnes, environ trois mois, et chaque membre doit pouvoir expliquer n'importe quelle partie du code en soutenance. On privilégie donc des technologies **déjà utilisées dans nos projets précédents** : pas de temps perdu à apprendre un outil, et des erreurs qu'on sait déjà résoudre.

## Décisions

| Besoin                        | Choix                                                                | Autres options étudiées                                 |
| ----------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------- |
| Langage                       | **TypeScript** (web et API)                                          | JavaScript                                              |
| Site web                      | **SvelteKit** (Svelte 5)                                             | React / Next.js, Vue / Nuxt                             |
| API                           | **Express** (Node.js)                                                | Fastify, NestJS                                         |
| Base de données et temps réel | **Cloud Firestore**                                                  | PostgreSQL + WebSocket, Supabase                        |
| Comptes                       | **Firebase Authentication**                                          | Comptes maison (mots de passe hachés nous-mêmes), Auth0 |
| Tests                         | **Vitest** (+ Supertest pour l'API)                                  | Jest                                                    |
| Formatage et contrôles        | **Prettier**, **ESLint**, **Husky** (pre-commit), **GitHub Actions** | Biome, GitLab CI                                        |

## Pourquoi

**Raison principale : on les connaît.** Toutes ces technologies ont été utilisées dans nos projets précédents. L'équipe est productive tout de suite, et la relecture des PR est plus facile.

- **TypeScript** : un seul langage pour le web et l'API ; les types évitent beaucoup d'erreurs et servent de documentation (par exemple le format des données importées).
- **SvelteKit** : peu de code pour une page, réactivité simple à comprendre, bonne documentation. Le HTML reste lisible, ce qui aide pour l'accessibilité.
- **Express** : le plus connu et le plus documenté des serveurs Node.js, très simple, rien de caché. Express 5 gère les erreurs des routes `async`.
- **Firestore** : le **temps réel est intégré** (`onSnapshot`) : le web, le mobile et le dashboard reçoivent les changements sans serveur WebSocket à écrire. Pas de serveur de base de données à installer ni à maintenir, et une offre gratuite suffisante pour le projet.
- **Firebase Authentication** : mots de passe hachés et sessions gérés par Firebase (exigence de sécurité du sujet) ; les rôles sont des _custom claims_ vérifiés par l'API à chaque requête. Fonctionne aussi sur mobile.
- **Vitest** : rapide, même configuration que Vite (utilisé par SvelteKit), compatible avec la syntaxe de Jest.
- **Prettier, ESLint, Husky, GitHub Actions** : formatage automatique sans débat de style, code mort et erreurs courantes signalés (ESLint, ajouté le 28 décembre 2026), tests avant chaque commit, CI gratuite et intégrée au dépôt et au GitHub Project.

## Conséquences

- **Toutes les écritures passent par l'API** ; les clients ne font que lire Firestore. Les règles de sécurité Firestore (`firestore.rules`) interdisent toute écriture depuis un client. Voir [architecture.md](../technique/architecture.md).
- **Base NoSQL** : pas de jointures ni de contraintes d'intégrité ; le modèle est documenté dans [modele-donnees.md](../technique/modele-donnees.md) et les validations sont faites par l'API (zod).
- **Dépendance à Firebase** (service de Google) et à ses **quotas gratuits** (50 000 lectures et 20 000 écritures par jour) : à surveiller pendant les tests de charge (voir [tests-de-charge.md](../technique/tests-de-charge.md)).
- **Tests sans connexion** : Firebase est simulé dans les tests (fausse base en mémoire), ce qui garde la CI rapide et indépendante.
- Le site est une application **100 % navigateur** (pas de rendu serveur) : plus simple, mais pas de référencement des pages, ce qui n'est pas un besoin du projet.
- L'application mobile fait l'objet d'une décision à part : [0003](0003-application-mobile.md).
