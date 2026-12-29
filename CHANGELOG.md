# Changelog

Les changements notables du projet sont listés ici. Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), versions selon [SemVer](https://semver.org/lang/fr/) (voir [CONTRIBUTING.md](CONTRIBUTING.md#6-les-versions)).

Chaque pull request ajoute sa ligne dans « Non publié ».

## [Non publié]

### Ajouté

- Page d'administration du barème des pronostics, pour les tournois internes et importés (#98).
- Simulateur en temps réel : chaque match reste ouvert aux pronostics pendant `--window` secondes avant son appel, pour que le public (le jury en démo) ait le temps de voter (#104).
- Identité NOSTRA : nom, logo, icône, charte graphique (document et PDF), polices libres auto-hébergées (#47).
- Page d'accueil : un vrai match en direct avec la répartition du public, tournois en direct et à venir, fonctionnement des pronostics, meilleurs pronostiqueurs (#48).
- `npm run demo` : la plateforme complète avec des tournois simulés, sur l'émulateur Firebase, sans identifiants ni quota consommé ; rejouée en CI (#109).
- ESLint sur tout le dépôt, dans le hook pre-commit et la CI (#110).
- Limite de 300 requêtes par minute et par compte, en-têtes de sécurité sur l'API et le site (#111).
- Audit d'accessibilité : deux thèmes, pages connectées et d'administration, contraste du focus (#112).
- Pronostics en arbre complet, et choix du mode (match par match, arbre complet ou les deux) par tournoi ou par phase (#115).
- Groupes d'amis privés : lien d'invitation, classement du groupe, pronostics des amis visibles une fois verrouillés (#116).
- Page Classements : général et par saison ; badges et titres (#117).
- Simulateur : tournois par équipes et arbres complets (`--team-size`, `--mode`), 4e tournoi de démo (#118).
- Pages d'administration Comptes (rechercher, renommer, changer le rôle, suspendre) et Journal d'audit (#123).
- Profil : liste des points corrigés après coup (#124).

### Modifié

- Vue graphique des arbres : traits entre les matchs, numéros, « Vainqueur du match 3 », et lecture complète au lecteur d'écran (#128).
- Pages d'administration refaites selon la charte ; le menu d'administration a sa propre ligne (#128).
- Charte NOSTRA appliquée à tout le site (thème sombre par défaut, clair selon le système, dashboard toujours sombre) : en-tête et pied de page, cartes de tournois, arbre, pronostics en tuiles, dashboard, formulaires et tableaux ; captures du README refaites. Audit d'accessibilité relancé dans les deux thèmes (#47).
- Le produit s'appelle NOSTRA dans toute l'interface (titres des pages, source « NOSTRA » des tournois internes).

### Corrigé

- Corriger un score, ou confirmer celui de l'adversaire, n'efface plus les statistiques des manches (#121).
- Tournoi importé : un match supprimé ou renuméroté par la source ne reste plus en double, ses pronostics suivent ; une correction de la source est journalisée (#122).
- La CI ne tourne plus deux fois sur chaque pull request (#126).
- Dépendances vulnérables mises à jour (`websocket-driver`, `firebase`, `@grpc/grpc-js`) ; `/health` n'écrit plus dans Firestore (#111).
- Simulateur en temps réel : plus d'attente devant un match déjà fermé aux pronostics (#106).

### Documentation

- Mini-charte graphique de 2 pages (#125) ; guide de modération (#123) ; modèle de données à jour (#126).
- Captures des pages principales dans le README (#100).
- Temps réel : du résultat à l'écran, classements, dashboard, coupures, limites ; guide des groupes d'amis (#119).
- Usage de l'IA déclaré pour les visuels et le simulateur (#113).

## [0.1.0] — 2026-12-19

Première version de développement : tournois internes, import start.gg, Pick'em, pronostics, classements, dashboard, simulateur et déploiement. L'application mobile n'est pas encore commencée.

### Ajouté

- Pick'em : modèles de questions résolues automatiquement à partir des résultats, création par l'admin, réponse sur la page du tournoi, démo sur les imports start.gg (#60 à #63).
- Pronostics match par match : verrouillage à l'heure du serveur, barème configurable, points croissants dans l'arbre, historique des corrections (#49, #70, #72).
- Classements du tournoi et général (pronostics et Pick'em) et dashboard plein écran en direct (#71, #73).
- Simulateur : comptes générés, résultats réalistes, tournois joués en accéléré ou en temps réel, 3 tournois de démo, nettoyage des données de test (#65 à #67, #74, #87).
- Tests de charge documentés : Pick'em jusqu'à 2 500 spectateurs, pronostics de 500 spectateurs sur un même match (#68, #74, #89).
- Déploiement auto-hébergé : image Docker sur GHCR, Docker Compose et Watchtower sur le port 6100 (#77).
- Pièce jointe aux litiges, téléchargeable par les joueurs (#54, #85).
- Accessibilité : audit WCAG 2.2 AA automatisé (`npm run audit:a11y`), corrections, déclaration d'accessibilité `/accessibilite` (#82, #89).
- Installation en une commande (`npm run setup`) et déploiement continu : règles Firestore et données de démo à chaque merge sur `main` (#57, #58).
- Tournois internes : comptes et rôles, jeux et statistiques, formats (élimination simple et double avec exempts, poules, ronde suisse, FFA), qualifications entre étapes, seeding et départage, création, duplication et modèles, inscriptions, équipes, liste d'attente, check-in, déroulement des matchs (scores, double confirmation, litiges, forfaits, planning, notifications), pages publiques avec arbre et vue liste, import CSV / JSON (#21 à #39).
- Import de tournois start.gg : recherche par nom ou URL, synchronisation toutes les 2 minutes, mode dégradé, page d'import, lien vers la source ; modèle de données commun (#11, #12).
- Mise en page de base du site.
- CI (format, tests et builds du backend et du frontend) et hook pre-commit (#9).
- README, initialisation du backend et du frontend (#1, #2, #4, #6).

### Corrigé

- Recalcul d'un tournoi un seul à la fois, tournois sur invitation cachés des listes, email jamais affiché comme nom, spectateurs refusés dans les équipes (#51 à #53, #55).
- Pick'em : réponse libre pour les statistiques des imports, date de clôture passée refusée, questions rouvertes si le tournoi n'est plus terminé (#86).
- Pronostics : un résultat traité à la fois par tournoi, score exact conservé, changement de barème dans la même file que les résultats, moins de lectures Firestore par résultat (#88, #91).
- Tournois importés sans visibilité : migration au déploiement (#85).
- Pronostics du 1er tour ouverts quand le tournoi est lancé à l'heure ou en retard (#96).

### Documentation

- ADR (stack technique, déploiement, React Native pour le mobile), CONTRIBUTING, licence, CHANGELOG, code de conduite, modèles d'issue et de PR (#76, #80, #81).

### Sécurité

- Règles Firestore des jeux, profils et notifications déployées (#50).
- Protection de `main` : checks de la CI obligatoires et une approbation requise (#79).
