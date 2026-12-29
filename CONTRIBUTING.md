# Contribuer

Ce guide décrit comment une modification arrive dans le projet, de l'issue au merge. Pour installer le projet : section **Installation** du [README](README.md) (`npm run setup`).

## 1. L'issue

Tout travail commence par une **issue** dans le [GitHub Project](https://github.com/users/Hyunsuke/projects/2), créée avec un modèle (fonctionnalité, bug ou tâche). Elle doit avoir :

| Champ                   | Valeur                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| Responsable             | La personne qui fait le travail                                                             |
| Type                    | `Feature`, `Bug` ou `Task`                                                                  |
| Labels                  | `enhancement`, `bug`, `documentation`, `accessibility`, `chore`…                            |
| Priority                | `P0` indispensable pour la démo ou la soutenance · `P1` important · `P2` bonus              |
| Size                    | `XS` < 1 h · `S` ≈ ½ journée · `M` ≈ 1 jour · `L` ≈ 2–3 jours · `XL` > 3 jours (à découper) |
| Start date, Target date | Dates prévues                                                                               |
| Status                  | `Backlog` → `Ready` → `In progress` → `In review` (PR ouverte) → `Done` (mergée)            |

Le titre décrit le besoin en langage naturel, sans préfixe de commit (ex. « Générer l'arbre de double élimination avec exempts »).

## 2. La branche

**Stratégie : une branche par issue, partie de `main`, mergée par pull request** (GitHub Flow).

- `main` est toujours stable : chaque merge est déployé automatiquement (règles Firestore, données de démo, image Docker de la plateforme). On ne committe jamais directement sur `main` : elle est protégée.
- Nom : `<type>/<n° de l'issue>-<description-courte>`, ex. `feat/60-pickem`, `fix/50-tournament-review-fixes`, `docs/80-repository-files`. Le plus simple : bouton **Create a branch** dans l'issue, ou `gh issue develop <n°> --name <nom> --base main`, ce qui lie la branche à l'issue.
- Les branches vivent peu de temps : une issue = une branche = une PR.
- **Travail qui dépend d'une PR pas encore mergée** : partir de sa branche et l'écrire en tête de la description de la PR (« À merger après #… »). Les PR se mergent alors dans l'ordre.
- Une fois la PR mergée, la branche est supprimée.

## 3. Les commits

Format [Conventional Commits](https://www.conventionalcommits.org/fr/) : `<type>(<portée>): <description>`, en anglais, à l'impératif.

| Type       | Pour                                               |
| ---------- | -------------------------------------------------- |
| `feat`     | Nouvelle fonctionnalité                            |
| `fix`      | Correction de bug                                  |
| `docs`     | Documentation seule                                |
| `test`     | Tests seuls                                        |
| `refactor` | Changement de code sans changement de comportement |
| `ci`       | Pipeline, déploiement                              |
| `chore`    | Outillage, dépendances, ménage                     |

Exemples : `feat(pickem): add resolution engine`, `fix(inscriptions): block spectators from teams`. Le corps du commit explique le pourquoi, en français, et peut fermer une issue (`Closes #60`).

Le hook **pre-commit** vérifie les fichiers modifiés avec ESLint, les formate avec Prettier et lance tous les tests : un commit dont une vérification échoue est refusé. Pour tout vérifier : `npm run lint`.

## 4. La pull request

1. Ouvrir la PR vers `main` avec le modèle proposé : résumé, issue liée (`Closes #n°`), comment tester, cases à cocher.
2. Passer l'issue en `In review`.
3. **Conditions de merge** (imposées par la protection de `main`) :
   - les checks `Format`, `Backend` et `Frontend` de la CI sont verts ;
   - **un autre membre a approuvé** la PR ;
   - toutes les discussions sont résolues.
4. La personne qui relit vérifie le code, les tests, l'accessibilité, la documentation, et qu'elle saurait expliquer le code en soutenance.
5. Merge, puis suppression de la branche. L'issue passe en `Done`.

## 5. Ce que chaque PR doit contenir

- **Tests** pour la logique touchée ; les appels externes (Firebase, start.gg) sont simulés, les tests passent sans connexion. Lancer un seul test : `cd backend && npx vitest run tests/<fichier>.test.ts`.
- **Code simple**, réutilisant l'existant : lire [docs/technique/architecture.md](docs/technique/architecture.md) (dont le tableau « Code réutilisable ») avant d'écrire.
- **Documentation à jour** dans la même PR : architecture, [modèle de données](docs/technique/modele-donnees.md), [API](docs/api/openapi.yaml), guides utilisateur, et une ligne dans [CHANGELOG.md](CHANGELOG.md) (section « Non publié »).
- **Accessibilité** (WCAG 2.2 AA) : utilisable au clavier, focus visible, libellés, erreurs liées aux champs, information jamais portée par la seule couleur.
- **Aucun secret** (clés Firebase, jeton start.gg) : variables dans `.env`, documentées dans `.env.example`.
- **Usage de l'IA** : mettre à jour la déclaration du README si un nouvel outil ou un nouvel usage apparaît. Tout code généré est relu et doit pouvoir être expliqué.

## 6. Les versions

Numérotation [SemVer](https://semver.org/lang/fr/) : `MAJEUR.MINEUR.CORRECTIF`.

- `CORRECTIF` (0.2.**1**) : corrections de bugs seulement.
- `MINEUR` (0.**3**.0) : nouvelles fonctionnalités, sans rien casser.
- `MAJEUR` (**1**.0.0) : changement incompatible. Les versions `0.x` sont celles du développement ; la `1.0.0` sera la version de la soutenance.

À chaque étape clé (follow-up, fin d'un lot de fonctionnalités, soutenance) :

1. Dans `CHANGELOG.md`, renommer « Non publié » en `[x.y.z] — date` et ouvrir une nouvelle section « Non publié » (dans une PR, comme le reste).
2. Après le merge, taguer `main` et publier :
   ```bash
   git switch main && git pull
   git tag -a vx.y.z -m "vx.y.z"
   git push origin vx.y.z
   gh release create vx.y.z --notes-from-tag
   ```

## 7. Code de conduite

Les échanges suivent le [code de conduite](CODE_OF_CONDUCT.md).
