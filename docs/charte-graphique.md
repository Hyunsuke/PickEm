# Charte graphique NOSTRA

<p><img src="charte/logo-nostra-clair.svg" alt="NOSTRA" width="320" /></p>

**NOSTRA** est le nom du produit : une plateforme de tournois et de pronostics en direct. Le nom vient de Nostradamus, le pronostiqueur le plus connu. Il ne reprend aucune marque existante (start.gg, Riot Games, League of Legends) et ne fait pas référence à l'école.

La fonctionnalité de questions personnalisées garde son nom générique, « Pick'em ».

> - **À rendre et à présenter** : la mini-charte de 2 pages, [`charte/mini-charte-nostra.pdf`](charte/mini-charte-nostra.pdf) (source : [`charte/source/mini-charte.html`](charte/source/mini-charte.html)).
> - Version détaillée, avec exemples et maquettes (11 pages) : [`charte/charte-graphique-nostra.pdf`](charte/charte-graphique-nostra.pdf).

## Concept : la feuille de match

L'identité s'inspire de ce qu'on voit dans une salle de tournoi : arbres imprimés, tableaux de score, scotch de sol jaune. Elle est sombre et compétitive, sans effets décoratifs.

| On fait                                                                                  | On ne fait pas                                         |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Aplats de couleur, traits de 2 px, angles droits                                         | Dégradés, ombres portées, halos, effet verre           |
| Un seul accent (jaune sodium), réservé à l'action principale, à ton pronostic et au live | Plusieurs couleurs d'accent, du bleu ou du violet      |
| Survol = inversion franche des couleurs, sans transition                                 | Animations sur chaque bouton, effets de brillance      |
| Chiffres en monospace alignés (scores, horaires, points)                                 | Chiffres de largeur variable qui « dansent » en direct |
| États portés par une forme : hachures = verrouillé, ✓ = juste, ✕ = faux, ● = en direct   | Information portée par la couleur seule                |

## Logo

| Fichier                                                          | Usage                                         |
| ---------------------------------------------------------------- | --------------------------------------------- |
| [`charte/logo-nostra-sombre.svg`](charte/logo-nostra-sombre.svg) | Logo sur fond sombre (web, dashboard, mobile) |
| [`charte/logo-nostra-clair.svg`](charte/logo-nostra-clair.svg)   | Logo sur fond clair (documents, thème clair)  |
| [`charte/icone-nostra.svg`](charte/icone-nostra.svg)             | Favicon, icône de l'application mobile        |

- **Le logo** est un lettrage dessiné sur une grille de 4 unités (traits de 8). Le « O » est un œil carré : sa pupille jaune sodium est le pronostic qui voit le résultat avant tout le monde.
- **L'icône** est un raccord d'arbre de tournoi (deux joueurs qui deviennent un vainqueur) qui aboutit sur la pupille jaune.
- **Zone de protection** : laisser autour du logo un espace au moins égal à la hauteur du « O ».
- **Taille minimale** : 80 px de large pour le logo, 16 px pour l'icône.
- **Interdits** : déformer, ajouter une ombre ou un dégradé, changer la couleur de la pupille, poser le logo sur une photo chargée.

## Couleurs

Le thème sombre est celui par défaut (web, dashboard projeté en LAN, mobile). Le thème clair s'active quand le système de l'utilisateur le demande.

| Rôle (variable CSS)                | Sombre    | Clair     | Usage                                                      |
| ---------------------------------- | --------- | --------- | ---------------------------------------------------------- |
| Fond (`--color-bg`)                | `#0F0F0D` | `#F1EEE4` | Charbon / papier                                           |
| Surface (`--color-surface`)        | `#1A1A17` | `#E4E0D3` | Cartes, lignes de match                                    |
| Trait (`--color-line`)             | `#34342E` | `#CFCBBE` | Lignes de l'arbre, séparateurs (décoratif)                 |
| Trait fort (`--color-line-strong`) | `#6E6B61` | `#7C786D` | Bordures de champs et de boutons                           |
| Texte (`--color-text`)             | `#F1EEE4` | `#0F0F0D` | Os / encre                                                 |
| Texte secondaire                   | `#A29F94` | `#5C5A52` | Métadonnées, libellés                                      |
| Accent (`--color-accent`)          | `#FFC21A` | `#FFC21A` | Jaune sodium, **en fond uniquement**, texte charbon dessus |
| Accent en texte                    | `#FFC21A` | `#7A5A00` | Liens actifs, ton pronostic                                |
| Focus (`--color-focus`)            | `#FFC21A` | `#7A5A00` | Contour du focus clavier                                   |
| Alerte (`--color-danger`)          | `#FF4F5E` | `#B3261E` | Erreurs, litiges : toujours avec une icône ou un texte     |

### Contrastes vérifiés (WCAG 2.2 AA)

| Combinaison                           | Ratio  | Exigence           |
| ------------------------------------- | ------ | ------------------ |
| Texte sur fond (sombre)               | 16,5:1 | 4,5:1 ✓            |
| Texte secondaire sur surface (sombre) | 6,6:1  | 4,5:1 ✓            |
| Charbon sur sodium (bouton principal) | 11,9:1 | 4,5:1 ✓            |
| Alerte sur surface (sombre)           | 5,4:1  | 4,5:1 ✓            |
| Trait fort sur surface (sombre)       | 3,3:1  | 3:1 (composants) ✓ |
| Texte secondaire sur fond (clair)     | 6,0:1  | 4,5:1 ✓            |
| Accent en texte sur fond (clair)      | 5,5:1  | 4,5:1 ✓            |
| Alerte sur fond (clair)               | 5,6:1  | 4,5:1 ✓            |
| Trait fort sur fond (clair)           | 3,8:1  | 3:1 (composants) ✓ |
| Focus sur fond (clair)                | 5,5:1  | 3:1 (composants) ✓ |

Le jaune sodium n'est **jamais** utilisé comme couleur de texte sur fond clair (ratio trop faible) : on prend alors `--color-accent-text`.

## Typographie

Les trois polices sont sous licence libre (SIL Open Font License) et auto-hébergées via [Fontsource](https://fontsource.org) : aucune requête vers un service externe, et elles fonctionnent hors ligne en LAN.

| Rôle     | Police                    | Usage                                                                            |
| -------- | ------------------------- | -------------------------------------------------------------------------------- |
| Titres   | **Big Shoulders Display** | Majuscules, graisse 800, condensée. Titres, noms d'équipe à l'écran du dashboard |
| Texte    | **Archivo**               | Texte courant, formulaires, boutons (majuscules espacées)                        |
| Chiffres | **IBM Plex Mono**         | Scores, horaires, points, compte à rebours (`.mono`, `<time>`, `<data>`)         |

Échelle : 14 / 16 / 20 / 28 / 40 / 64 px (`--text-sm` à `--text-3xl`). Le texte courant reste à 16 px minimum et s'agrandit jusqu'à 200 % sans perte de contenu.

## Éléments d'interface

- **Boutons** : angles droits, bordure de 2 px, majuscules espacées, 44 px de haut minimum. Principal = aplat sodium. Survol = inversion des couleurs.
- **Verrouillé** : un pronostic ou un bouton verrouillé prend le motif hachuré (`--pattern-locked`) **et** une icône de cadenas avec le texte « Verrouillé ».
- **Juste / faux** : ✓ et « Juste », ✕ et « Faux ». La couleur ne fait que renforcer.
- **En direct** : un carré plein ● suivi de « EN DIRECT » en majuscules. Pas de pulsation (ou une seule, désactivée avec `prefers-reduced-motion`).
- **Focus clavier** : contour de 3 px (`--color-focus`), sodium en sombre et `#7A5A00` en clair, toujours visible.
- **Arbre de tournoi** : traits de 2 px en `--color-line`, chemin du vainqueur en `--color-text`, ton pronostic marqué par la pupille sodium.

## Déclinaisons

| Support   | Particularités                                                                                              |
| --------- | ----------------------------------------------------------------------------------------------------------- |
| Web       | Thème sombre par défaut, thème clair selon le système. Variables dans `frontend/src/lib/styles/nostra.css`. |
| Dashboard | Toujours sombre (projection en salle). Chiffres en Plex Mono très grands, logo en haut à gauche.            |
| Mobile    | Mêmes couleurs et polices. Zones tactiles de 48 dp minimum, tailles de texte dynamiques respectées.         |

## Dans le code (web)

La charte est appliquée à tout le site. Deux feuilles de style globales, chargées une fois par `src/routes/+layout.svelte` :

| Fichier                              | Contenu                                                                                                  |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `frontend/src/lib/styles/nostra.css` | Variables (couleurs, typos, espacements), titres, liens, focus, boutons, étiquettes, « en direct »       |
| `frontend/src/app.css`               | Composants communs : cartes, formulaires, tableaux, messages, mise en page (n'utilise que les variables) |

| Besoin                                    | À écrire                                                                              |
| ----------------------------------------- | ------------------------------------------------------------------------------------- |
| Action principale (une par bloc)          | `<button>` (aplat sodium) ou, pour un lien, `<a class="btn btn-primary">`             |
| Action secondaire                         | `<button class="secondary">` ou `<a class="btn">` ; `btn-sm` pour la version compacte |
| Choix d'affichage (vue arbre / vue liste) | `<div class="toggle-group" role="group">` + boutons `aria-pressed`                    |
| Métadonnée, en-tête de colonne            | `<span class="label">`                                                                |
| Format, source, statut                    | `<span class="tag">` ; ton pronostic : `tag tag-mine` ; litige : `tag tag-danger`     |
| En direct                                 | `<span class="live">En direct</span>` (carré plein + texte)                           |
| Chiffres (scores, points, horaires)       | `class="mono"`, ou `<time>` / `<data>` (monospace automatique)                        |
| Liste d'éléments avec actions à droite    | `<ul class="items">` ; suite d'étiquettes : `<div class="tags">`                      |
| Champ court (points, nombre)              | `class="short"` sur le champ                                                          |
| Page d'administration d'un tournoi        | `<AdminTournamentNav {tournament} title="…" />` : contexte, titre et menu             |
| Bloc sombre quel que soit le thème        | `data-theme="dark"` sur le bloc (utilisé par le dashboard)                            |

Composants de marque : `Logo` et `LockIcon` (`frontend/src/lib/brand/`), `SiteHeader` et `TournamentList` (`frontend/src/lib/components/`), `MatchCard` (`frontend/src/lib/home/`).
