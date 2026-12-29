# Importer un tournoi start.gg

_Pour les administrateurs._

Vous pouvez afficher sur NOSTRA un tournoi organisé sur [start.gg](https://www.start.gg) : ses phases, ses joueurs, ses matchs et ses résultats. Le public peut ensuite pronostiquer dessus comme sur un tournoi organisé sur NOSTRA.

## Importer un tournoi

1. Connectez-vous avec un compte administrateur.
2. Cliquez sur **Importer de start.gg** dans le menu.
3. Dans le champ **Nom ou URL du tournoi**, tapez :
   - soit le nom du tournoi (par exemple « Genesis ») ;
   - soit l'adresse de sa page start.gg, copiée depuis votre navigateur (par exemple `https://www.start.gg/tournament/power-grid-10/event/ultimate-singles`). C'est le moyen le plus sûr de trouver le bon tournoi.
4. Cliquez sur **Rechercher**.
5. Dans la liste des résultats, vérifiez le nom, le jeu et la date, puis cliquez sur **Importer**.

Un tournoi start.gg peut contenir plusieurs compétitions (une par jeu, ou « singles » et « doubles »). Chacune apparaît comme un résultat séparé : importez celle qui vous intéresse.

L'import prend quelques secondes pour un tournoi de quelques dizaines de joueurs, et jusqu'à quelques minutes pour un très gros tournoi. Le tournoi apparaît ensuite dans la liste **Tournois importés** : cliquez sur son nom pour ouvrir sa page.

Importer deux fois le même tournoi ne crée pas de doublon : il est simplement mis à jour.

## Mise à jour des résultats

- Tant que le tournoi n'est pas terminé, ses résultats sont **mis à jour automatiquement toutes les 2 minutes**.
- Pour mettre à jour tout de suite (ou après la fin du tournoi, si l'organisateur a corrigé un score), cliquez sur **Synchroniser** à côté du tournoi, dans la liste **Tournois importés**.
- Un tournoi importé est **en lecture seule** : ses résultats ne peuvent pas être modifiés sur NOSTRA. Ils viennent uniquement de start.gg.

## Si start.gg ne répond pas

La page du tournoi reste consultable avec les dernières données reçues. Un message indique que start.gg est indisponible et la date de ces données. La mise à jour reprend toute seule dès que start.gg répond à nouveau. Dans la liste **Tournois importés**, la colonne **Erreur de synchro** indique la cause du problème.

## Messages d'erreur fréquents

| Message                          | Que faire                                                                                           |
| -------------------------------- | --------------------------------------------------------------------------------------------------- |
| « Aucun tournoi trouvé »         | Essayez un autre nom, ou collez l'adresse exacte de la page du tournoi sur start.gg.                |
| « start.gg limite les requêtes » | Trop de demandes ont été envoyées à start.gg. Attendez une minute et réessayez.                     |
| « start.gg ne répond pas »       | start.gg est peut-être en panne. Réessayez plus tard ; les tournois déjà importés restent affichés. |
| « Réservé aux administrateurs »  | Votre compte n'a pas le rôle administrateur. Demandez à un administrateur de la plateforme.         |
| « Session invalide ou expirée »  | Déconnectez-vous puis reconnectez-vous.                                                             |
