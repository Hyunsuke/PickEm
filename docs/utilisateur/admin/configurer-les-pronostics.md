# Configurer les pronostics

_Pour les administrateurs._

Le public pronostique chaque match d'un tournoi : le vainqueur et, en option, le score exact. Les pronostics ferment automatiquement au début du match. Vous choisissez comment le public pronostique et combien de points rapporte un bon pronostic.

## Choisir le mode de pronostic

À faire **avant de lancer le tournoi** : le mode ne peut plus changer ensuite.

| Mode                | Ce que fait le public                                             |
| ------------------- | ----------------------------------------------------------------- |
| **Match par match** | Il pronostique chaque match, jusqu'à son début (mode par défaut)  |
| **Arbre complet**   | Il choisit tous les vainqueurs d'une phase avant qu'elle commence |
| **Les deux**        | Il peut faire les deux, les points s'additionnent                 |

1. Ouvrez **Gérer les tournois** → le tournoi → **Pronostics**.
2. Choisissez le mode du tournoi. S'il a plusieurs phases, vous pouvez régler chacune.
3. Enregistrez.

L'arbre complet n'est possible qu'en **élimination simple ou double**. Les poules, rondes suisses et FFA restent match par match, comme les tournois importés de start.gg.

## Régler le barème

1. Ouvrez la page des pronostics du tournoi :
   - tournoi interne : **Gérer les tournois** → le tournoi → **Pronostics** ;
   - tournoi importé : **Importer de start.gg** → lien **Barème des pronostics** sous le nom du tournoi ;
   - ou, depuis la page publique du tournoi, **Régler les pronostics**.
2. Remplissez les champs :
   - **Points pour le bon vainqueur** : ce que rapporte un bon vainqueur au premier tour (par défaut 10) ;
   - **Bonus pour le score exact** : ajouté si le score est juste aussi (par défaut 5, matchs en duel seulement) ;
   - **Points par bon vainqueur dans un arbre complet** : au premier tour (par défaut 10) ;
   - **Multiplicateur à chaque tour** : dans un arbre à élimination, les points sont multipliés à chaque tour (par défaut 2 : 10 points en quarts, 20 en demies, 40 en finale). Mettez 1 pour garder les mêmes points à chaque tour.
3. Vérifiez l'**aperçu** sous le formulaire, puis cliquez sur **Enregistrer le barème**.

Si une valeur est hors limites, le message sous le champ indique la valeur attendue.

## Changer le barème en cours de tournoi

C'est possible à tout moment : les points **déjà gagnés** sont recalculés avec le nouveau barème, et les classements sont mis à jour en direct.
