# Gérer les matchs, les scores et les litiges

_Pour les administrateurs._ Page du tournoi → **Matchs et litiges**.

## Planning

- **Planifier tout le tour** : une date et une heure pour tous les matchs d'un tour.
- **Gérer** un match → **Planning** : date et heure, durée estimée, poste / table / terrain. Les participants sont notifiés du changement d'horaire.
- **Appeler** un match : il passe « en cours » et ses participants sont notifiés (« votre match est appelé »).

L'heure d'un match sert aussi à fermer les pronostics : un pronostic n'est plus accepté une fois le match commencé.

## Saisir un score

**Gérer** → **Saisir le résultat** :

- Duel : les **manches gagnées** par chacun (en BO3 : 2-0 ou 2-1). Un match nul n'est possible qu'en poules ou en ronde suisse.
- FFA : l'**ordre d'arrivée** (1re place, 2e place…).
- **Détail des manches et statistiques** (facultatif) : vainqueur de chaque manche, carte, et les statistiques du jeu (personnage, kills, MVP…). Elles servent aux Pick'em.

Le résultat fait avancer l'arbre, met à jour les classements et les pronostics, en temps réel.

## Corriger un score

Même formulaire sur un match terminé (**Corriger le résultat**). Tout est recalculé en cascade : si un autre participant se qualifie, les matchs suivants déjà joués avec l'ancien qualifié sont **remis à jouer**. La correction et les résultats effacés sont notés dans le [journal d'audit](moderer-les-comptes.md#consulter-le-journal-daudit). Le détail des manches déjà saisi est repris dans le formulaire : modifiez-le seulement s'il est faux.

## Déclarations des joueurs et litiges

Les joueurs peuvent déclarer eux-mêmes leur score : il est validé quand **les deux camps déclarent le même**. S'ils ne sont pas d'accord, ou si un joueur conteste (avec une pièce jointe et/ou un lien vers une preuve), un **litige** s'ouvre et apparaît en haut de la page.

**Trancher ce litige** : lisez le motif, les déclarations et la preuve (bouton **Télécharger la pièce jointe** si le joueur en a joint une), écrivez votre **décision** (envoyée aux participants), puis :

- **Trancher avec ce score** : saisissez le bon score ;
- **Maintenir le résultat actuel** : le litige est fermé sans changement.

## Forfaits, retards, disqualifications

**Gérer** → **Forfait, disqualification ou retard** : choisissez le participant et le motif. Les autres participants gagnent le match. Une **disqualification** fait aussi perdre au participant tous ses matchs suivants.
