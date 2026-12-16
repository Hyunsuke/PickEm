# 0003 — Application mobile : React Native

- **Statut** : acceptée
- **Date** : 2026-12-17

## Contexte

Le sujet demande une application mobile **native ou multiplateforme** pour une seule plateforme (iOS **ou** Android) : suivi des tournois en direct, pronostics, Pick'em, classements et notifications. Un site emballé (PWA, Ionic/Capacitor, Cordova, WebView) est **interdit**. Le choix doit être justifié. L'application doit avoir ses propres tests et produire un build installable dans la CI.

## Options étudiées

| Option                           | Pour                                                                                              | Contre                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **React Native** (TypeScript)    | Même langage et mêmes outils que le reste du projet ; SDK Firebase JavaScript ; composants natifs | Une techno de plus à apprendre côté interface (pas de HTML)           |
| Flutter (Dart)                   | Bonnes performances, interface soignée                                                            | Nouveau langage (Dart), aucun code ni type partageable avec le projet |
| Swift (iOS) ou Kotlin (Android)  | Natif pur                                                                                         | Nouveau langage, tout est à réécrire, et il faut un Mac pour iOS      |
| PWA, Capacitor, Cordova, WebView | Réutiliserait le site                                                                             | **Interdit par le sujet**                                             |

## Décision

**React Native, en TypeScript**, avec une seule plateforme cible (choisie par la personne chargée du mobile).

## Pourquoi

- **Continuité avec le reste du projet** : le site et l'API sont déjà en TypeScript. L'application mobile parle le même langage, utilise les mêmes outils (npm, Prettier, tests en JavaScript) et peut reprendre les mêmes types de données (tournois, matchs, pronostics) et la même logique d'affichage. N'importe quel membre de l'équipe peut la relire.
- **Mêmes services** : le SDK Firebase JavaScript fonctionne en React Native. L'application lit Firestore en temps réel exactement comme le site, et appelle la même API pour écrire.
- **Vraie application native** : React Native affiche de vrais composants natifs, pas une page web ; il respecte donc l'interdiction du sujet. Il prend en charge l'accessibilité native (VoiceOver et TalkBack, tailles de texte dynamiques).
- **Technologie répandue** : documentation abondante, nombreux exemples, outils de test connus (Jest, React Native Testing Library).

## Conséquences

- Les exigences d'accessibilité mobile du sujet (lecteur d'écran, texte dynamique, zones tactiles ≥ 44 pt / 48 dp) s'appliquent aux composants React Native : à vérifier dans l'audit d'accessibilité.
- La CI devra construire l'application (APK Android ou build simulateur iOS) et lancer ses tests à chaque PR.
- Les notifications pourront s'appuyer sur la collection `notifications` déjà remplie par l'API.
