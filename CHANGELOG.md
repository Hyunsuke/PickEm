# Changelog

Les changements notables du projet sont listés ici. Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), versions selon [SemVer](https://semver.org/lang/fr/) (voir [CONTRIBUTING.md](CONTRIBUTING.md#6-les-versions)).

Chaque pull request ajoute sa ligne dans « Non publié ».

## [Non publié]

### Ajouté

- Installation en une commande (`npm run setup`) et déploiement continu : règles Firestore et données de démo à chaque merge sur `main` (#57, #58).
- Tournois internes : comptes et rôles, jeux et statistiques, formats (élimination simple et double avec exempts, poules, ronde suisse, FFA), qualifications entre étapes, seeding et départage, création, duplication et modèles, inscriptions, équipes, liste d'attente, check-in, déroulement des matchs (scores, double confirmation, litiges, forfaits, planning, notifications), pages publiques avec arbre et vue liste, import CSV / JSON (#21 à #39).
- Import de tournois start.gg : recherche par nom ou URL, synchronisation toutes les 2 minutes, mode dégradé, page d'import, lien vers la source ; modèle de données commun (#11, #12).
- Mise en page de base du site.
- CI (format, tests et builds du backend et du frontend) et hook pre-commit (#9).
- README, initialisation du backend et du frontend (#1, #2, #4, #6).

### Sécurité

- Protection de `main` : checks de la CI obligatoires et une approbation requise (#79).
