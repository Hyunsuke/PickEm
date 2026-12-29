# Audit d'accessibilité

Référentiel : **WCAG 2.2 niveau AA** (équivalent RGAA). La déclaration publiée sur la plateforme est la page [`/accessibilite`](../../frontend/src/routes/accessibilite/+page.svelte) : la mettre à jour après chaque audit.

## Méthode

| Type                           | Outil ou méthode                                                         | Ce qui est vérifié                                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Automatique                    | **axe-core 4.14** (le moteur de Lighthouse), critères WCAG 2.2 A et AA   | Contrastes, libellés des champs, noms des boutons et liens, structure des titres, rôles ARIA, langue, titres de page…                        |
| Semi-automatique (même script) | jusqu'à 60 appuis sur Tab sur chaque page                                | Chaque élément atteint au clavier a un **focus visible**, contrasté à 3:1 au moins                                                           |
| Semi-automatique (même script) | Page affichée sur 640 px de large (= zoom 200 % sur un écran de 1280 px) | **Pas de défilement horizontal** de la page                                                                                                  |
| Manuel                         | Lecture du code et des pages                                             | Alternatives (vue liste des arbres), annonces en direct regroupées, information jamais portée par la seule couleur, `prefers-reduced-motion` |
| Manuel                         | **Lecteur d'écran** (VoiceOver)                                          | Parcours complets : voir l'audit du 19 décembre                                                                                              |

Le plus simple, sans identifiants, sur des tournois simulés (la CI le fait à chaque push) :

```bash
npm run demo -- --audit    # à la racine
```

Sur une autre instance (site et API lancés, avec des tournois existants et un compte admin pour les pages d'administration) :

```bash
cd frontend
AUDIT_TOURNAMENTS=<id1>,<id2> AUDIT_EMAIL=<admin> AUDIT_PASSWORD=<mot de passe> npm run audit:a11y
```

Le script ([`frontend/scripts/audit-a11y.mjs`](../../frontend/scripts/audit-a11y.mjs)) pilote Chrome sans fenêtre et affiche, page par page, les problèmes trouvés. Il renvoie une erreur s'il en reste.

## Audit du 17 décembre 2026 (web)

**Pages** (24) : accueil, liste des tournois, connexion, inscription, déclaration d'accessibilité ; page publique et dashboard de 4 tournois (élimination simple avec pronostics et Pick'em, double élimination, FFA, import start.gg avec poules) ; administration : tournois, création, jeux, imports start.gg, profil, notifications, configuration, participants, matchs et litiges, import de fichier, Pick'em.

Environnement : Google Chrome 159 sur macOS, site en développement, données réelles du projet.

### Problèmes trouvés et corrigés

| Problème                                                                         | Critère WCAG          | Pages                                     | Correction                                                                                                                             |
| -------------------------------------------------------------------------------- | --------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| La zone de l'arbre qui défile horizontalement n'était pas atteignable au clavier | 2.1.1 Clavier         | Pages et dashboards des tournois en arbre | La zone est focusable (`tabindex="0"`, défilement avec les flèches) et nommée (`role="region"`, « … : arbre (défilement horizontal) ») |
| Au zoom 200 %, toute la page défilait horizontalement (jusqu'à 703 px)           | 1.4.10 Redistribution | Idem                                      | Les textes réservés aux lecteurs d'écran sortaient de la zone de l'arbre : la zone est maintenant `position: relative`                 |
| Focus invisible sur le champ de date                                             | 2.4.7 Focus visible   | Création d'un tournoi                     | Focus toujours visible sur les champs (`input:focus`, `:focus-within` pour les dates)                                                  |
| Pas de déclaration d'accessibilité                                               | Exigence du sujet     | —                                         | Page `/accessibilite`, lien dans le pied de page de toutes les pages                                                                   |

### Résultat après corrections

**24 pages sur 24 sans problème** détecté : aucune erreur axe, focus visible sur tous les éléments atteints au clavier, aucun défilement horizontal au zoom 200 %.

Points vérifiés à la lecture :

- Lien « Aller au contenu » en premier élément, `lang="fr"`, un titre de page par route.
- Arbres : vue graphique **et vue liste équivalente** sur la page du tournoi et le dashboard.
- Résultats écrits en toutes lettres (« vainqueur : … », « ✓ Bon pronostic », « ✗ Mauvaise réponse »), jamais par la seule couleur.
- Formulaires : libellé sur chaque champ, erreurs liées au champ (`aria-describedby`, `aria-invalid`) avec la correction attendue.
- Mises à jour en direct annoncées sans submerger : `aria-live="polite"` pour les messages d'action ; le dashboard annonce le dernier résultat au plus toutes les 15 secondes.
- `prefers-reduced-motion` respecté (feuille de style globale).

### Limite de cet audit

Les formulaires ouverts n'avaient pas pu être audités (tous les tournois étaient terminés) : c'est fait le 19 décembre, ci-dessous.

## Audit du 19 décembre 2026 : formulaires ouverts et arbre d'accessibilité

**Tournoi en cours** créé avec le simulateur (élimination simple à 4) : demi-finales jouées, **pronostic de la finale ouvert** et **7 questions Pick'em ouvertes** (nombre, oui/non, liste, réponse libre). Le script d'audit visite maintenant aussi la page du tournoi et le dashboard **une fois connecté**, là où les formulaires s'affichent.

En plus d'axe-core, l'**arbre d'accessibilité** de Chrome (ce que lit un lecteur d'écran : rôles, noms, titres) a été relevé sur la page du tournoi et le dashboard.

### Problèmes trouvés et corrigés

| Problème                                                                                                                               | Critère WCAG                   | Correction                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Les 7 champs Pick'em s'appelaient tous « Votre réponse », et les boutons « Valider ma réponse », sans la question                      | 2.4.6 En-têtes et étiquettes   | La question est ajoutée au nom (texte masqué à l'écran) : « Votre réponse : Qui remportera le tournoi ? »                              |
| Titres des tours de l'arbre en `h5` sous un `h3` (page) ou un `h2` (dashboard) : niveaux sautés, gênants pour la navigation par titres | 1.3.1 Information et relations | Arbre et vue liste : titres un niveau sous le titre qui les précède (paramètre `level` : 4 sur la page du tournoi, 3 sur le dashboard) |
| Tableaux « Planning » et « Participants » sans nom                                                                                     | 1.3.1 Information et relations | Nommés par le titre de leur section (`aria-labelledby`)                                                                                |

### Résultat

**22 pages sur 22 sans problème** (axe, clavier, zoom 200 %), dont la page et le dashboard du tournoi en cours, connecté. Le formulaire de pronostic est bien exposé : groupe « Finale : LynxRapide3 contre LoupRapide2 », boutons radio « … gagne », liste « Score exact (facultatif, bonus) », bouton « Pronostiquer ».

## Audit du 19 décembre 2026 : parcours au lecteur d'écran

Les 5 parcours prévus, faits sur un tournoi joué en direct par le simulateur (élimination simple à 4, 3 spectateurs), avec un compte spectateur créé pour l'occasion. Pour chaque étape, on a relevé ce que VoiceOver lit : l'arbre d'accessibilité de Chrome (noms, rôles, états, descriptions), **l'endroit où se trouve le focus** après chaque action, et le texte des zones `aria-live` et de leurs mises à jour, horodatées.

| Parcours                                        | Ce qui est lu                                                                                                                                                                                                                                                   | Blocage                                                                                     |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1. Créer un compte, se connecter                | Lien « Aller au contenu » en premier ; champs avec libellé et consigne (« Au moins 8 caractères. ») ; groupe « Je veux ». Après l'inscription, le titre de la nouvelle page est annoncé.                                                                        | Erreur de saisie non lue, focus perdu (1) ; boutons radio non groupés (2)                   |
| 2. Ouvrir un tournoi                            | Titres sans saut de niveau (h1 → h2 → h3 → h4) ; menu « Sections de la page » ; boutons « Vue arbre » / « Vue liste » avec leur état ; vue liste en phrases (« LoupRapide2 contre LynxRapide3, en cours — 14:39 ») ; tableaux nommés avec en-têtes de colonnes. | Aucun                                                                                       |
| 3. Pronostiquer, répondre à un Pick'em          | Chaque champ Pick'em porte sa question ; oui/non dans un groupe nommé ; confirmation annoncée (« Réponse enregistrée : « … » »).                                                                                                                                | Erreur non lue et focus perdu (1) ; erreur générale du pronostic jamais lue (3)             |
| 4. Dashboard                                    | Une annonce par résultat, et rien d'autre : « Dernier résultat : Finale, LynxRapide3 2 – 1 FauconRapide4, vainqueur : LynxRapide3 » (3 annonces pour 3 matchs en 2 minutes). Classements nommés « Ce tournoi (3 pronostiqueurs) » et « Général ».               | Aucun                                                                                       |
| 5. Admin : tournoi, score, litige (par le code) | Formulaire de création : erreurs liées aux champs ; saisie du score : groupe « Saisir le résultat (BO3) », « Manches gagnées par … » ; litige : motif, déclarations, « Décision (envoyée aux participants) ».                                                   | Focus perdu à l'ouverture et à la fermeture d'un match ou d'un litige (4) ; titre sauté (5) |

### Problèmes trouvés et corrigés

| #   | Problème                                                                                                                                                                                                                                               | Critère WCAG                                              | Correction                                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Tous les formulaires** : le bouton est désactivé pendant l'envoi, le focus retombe alors sur la page entière. L'erreur s'affiche sous le champ mais n'est pas lue, et le lecteur d'écran repart du haut de la page (vérifié : inscription, Pick'em). | 3.3.1 Identification des erreurs, 2.4.3 Parcours du focus | `keepFocusAfterSubmit` (`frontend/src/lib/focus.ts`, une fois dans le layout) : le focus revient sur le premier champ en erreur (son libellé, « non valide » et le message sont lus), sinon sur le bouton. |
| 2   | Boutons radio « joueur / spectateur » sans attribut `name` (inscription, profil) : deux groupes de 1, flèches inopérantes                                                                                                                              | 1.3.1 Information et relations                            | `name="role"`                                                                                                                                                                                              |
| 3   | Pronostic : une erreur qui ne concerne aucun champ (match fermé entre-temps…) s'affichait sans être annoncée                                                                                                                                           | 4.1.3 Messages d'état                                     | `role="alert"` ; le bouton « Pronostiquer » porte aussi le nom du match (texte masqué)                                                                                                                     |
| 4   | Admin, matchs : « Gérer » et « Trancher ce litige » sont remplacés par le formulaire, « Fermer » le fait disparaître : le focus était perdu                                                                                                            | 2.4.3 Parcours du focus                                   | Le focus va au premier champ du formulaire ouvert, puis revient sur « Gérer » à la fermeture                                                                                                               |
| 5   | Admin, matchs : tours en `h4` directement sous le `h2` de la phase quand il n'y a pas de poules                                                                                                                                                        | 1.3.1 Information et relations                            | `h3` sans poules, `h4` sous « Poule … »                                                                                                                                                                    |

Après corrections, refait sur la page du tournoi : Pick'em envoyé vide → focus sur le champ, avec `aria-invalid` et le message « Indiquez un nombre entier positif (ex. 3) » ; réponse valide → focus sur « Modifier ma réponse », confirmation annoncée.

### Limites

- **Écoute réelle** : faite ensuite par Henri Gey Bechalier, le 19 décembre 2026, avec **VoiceOver sur macOS**. Les parcours ont été écoutés en plus du relevé ci-dessus. VoiceOver est le lecteur d'écran visé par le projet.
- **Pronostic d'un match** : le formulaire n'était pas ouvert pendant le parcours, car la finale est appelée dès la fin des demi-finales. Son balisage a déjà été relevé lors de l'audit précédent ; la correction (3) a été vérifiée dans le code.
- **Admin** : parcours fait à la lecture du code, sans compte administrateur de test.

## Audit du 26 décembre 2026 : charte NOSTRA appliquée

La charte graphique (`docs/charte-graphique.md`) est maintenant appliquée à tout le site : thème sombre par défaut, thème clair si le système le demande, dashboard toujours sombre. Les couleurs, le focus et plusieurs composants ont changé : l'audit automatique a été relancé **dans les deux thèmes**.

Environnement : Chromium 140 sous Linux (WSL), axe-core 4.14, site en développement, données réelles du projet.

### Résultat

- **Thème sombre** : 11 pages sur 11 sans problème (accueil, tournois, connexion, inscription, déclaration ; page et dashboard de 3 tournois : double élimination, ronde suisse, import start.gg).
- **Thème clair** (`prefers-color-scheme: light` émulé) : 7 pages sur 7 sans problème.
- Contrastes de la charte revérifiés par axe sur les deux thèmes (texte, texte secondaire, accent en texte, alerte, bordures des champs).

Changements qui touchent l'accessibilité, vérifiés à la lecture :

- **Focus** : contour de 3 px, sodium en thème sombre et plus foncé (`#7A5A00`) en thème clair, plus un liseré de la couleur du fond pour rester visible sur un aplat sodium.
- **Boutons désactivés** : hachures (et non une simple opacité), en plus de l'attribut `disabled`.
- **Liste des tournois** (accueil et `/tournois`) : chaque carte a un vrai titre qui porte le lien ; le filtre passe d'une liste déroulante à des boutons `aria-pressed` groupés (`role="group"`, « Afficher »).
- **Pronostic d'un match** : les boutons radio restent de vrais `input type="radio"`, présentés en grandes tuiles (56 px de haut) ; la barre de répartition du public est décorative (`aria-hidden`), le pourcentage reste écrit.
- **En direct** : carré plein **et** texte « En direct » ; litige : étiquette avec le mot « Litige ».
- Pas d'en-tête fixe en haut de l'écran : rien ne masque l'élément qui a le focus (2.4.11).

### Limites

- **Pages d'administration** : pas de compte administrateur de test, elles n'ont pas été repassées dans le script. Leur rendu a été vérifié en captures d'écran ; elles utilisent les mêmes composants communs (`app.css`) que les pages auditées.
- Pas de nouvelle écoute au lecteur d'écran : la structure (titres, noms, formulaires) n'a pas changé, sauf les points listés ci-dessus.

## Audit du 28 décembre 2026 : toutes les pages avec la charte, administration comprise

L'audit précédent n'avait pas repassé les pages d'administration, et axe-core ne mesure pas le contraste du focus : en thème clair, le contour jaune n'avait qu'un contraste de 1,4:1 (corrigé par `--color-focus`, 5,5:1). Le script vérifie maintenant ce contraste (WCAG 1.4.11), les **deux thèmes** et les pages **connectées**.

Environnement : Google Chrome sous Linux (GitHub Actions), axe-core 4.14, démo locale sur l'émulateur Firebase : ronde suisse, double élimination et FFA terminées, double élimination en cours avec **pronostics ouverts**, poules à venir avec **Pick'em ouverts**.

### Résultat

**32 pages sur 32 sans problème, dans les deux thèmes** (axe, clavier, zoom 200 %), 1 086 éléments atteints au clavier : 16 pages publiques, 6 pages de compte et d'administration générale, 4 pages de tournoi en tant qu'utilisateur connecté, 6 pages d'administration d'un tournoi.

Refait le même jour avec les pages ajoutées depuis (arbre complet, classements, groupes d'amis) : **37 pages sur 37 sans problème**, 1 350 éléments atteints au clavier. La CI joue aussi ces parcours dans Chrome : remplir un arbre, créer un groupe, inviter, voir les pronostics verrouillés d'un ami.

Le 29 décembre, avec les pages Comptes et Journal et sans la maquette : **38 pages**, 1 696 éléments atteints au clavier. Un seul problème, corrigé : au zoom 200 %, la page Comptes défilait horizontalement (textes pour lecteur d'écran qui sortaient du tableau).

Pour s'assurer que le script détecte bien les défauts, l'ancien contour jaune et un champ sans libellé ont été remis dans une copie : les deux ont été signalés.

### Limites

- Tests automatiques seulement : pas de nouvelle écoute au lecteur d'écran.
- États non couverts : litige ouvert, messages d'erreur des formulaires, page d'un tournoi importé de start.gg (la démo locale n'a pas de jeton).

## 29 décembre 2026 : vue graphique des arbres et pages d'administration (#128)

| Problème                                                                                                                         | Critère WCAG                   | Correction                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vue arbre : noms, coches et scores lus par morceaux, sans dire quel match vient ensuite ; à l'écran, aucun trait entre les tours | 1.3.1 Information et relations | Chaque match est lu en une phrase (« Match 1 : Kestrel 2 – 0 Rafale, vainqueur : Kestrel. Suite : match 5, Demi-finales. ») ; le dessin est masqué au lecteur d'écran (`aria-hidden`) et relié par des traits |
| Places vides toutes nommées « À déterminer »                                                                                     | 1.3.1 Information et relations | « Vainqueur du match 3 », « Perdant du match 6 »                                                                                                                                                              |
| Menu d'administration plus large que l'écran : le lien « Journal » était coupé                                                   | 1.4.10 Redistribution          | Le menu a sa propre ligne                                                                                                                                                                                     |

Vérifié : phrases testées (`frontend/src/lib/bracket.test.ts`), pages regardées dans les deux thèmes et à 640 px, audit automatique complet en CI. **Pas encore écouté** avec VoiceOver.

Limite : un tournoi importé de start.gg n'indique pas le match suivant ; les traits et la « Suite » n'apparaissent pas.

## À faire

### Lecteur d'écran

Réécouter avec VoiceOver : vue arbre, arbre complet, groupes, classements, comptes et journal.

### Application mobile

À auditer quand elle existera : VoiceOver ou TalkBack, tailles de texte dynamiques, zones tactiles d'au moins 44 pt / 48 dp, contrastes.
