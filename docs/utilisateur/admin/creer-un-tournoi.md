# Créer un tournoi interne et ses étapes

_Pour les administrateurs._

## Créer le tournoi

1. Menu **Gérer les tournois**, puis **Créer un tournoi**.
2. **Informations** : nom, jeu (déclarez-le d'abord dans **Jeux** s'il manque), dates, lieu (en ligne, en présentiel ou mixte : l'adresse est alors obligatoire), visibilité, description et règlement.
   - **Publique** : le tournoi apparaît dans la liste des tournois.
   - **Sur invitation** : il n'est pas listé ; pour s'inscrire, il faut le code d'invitation. Le lien à partager (avec le code) s'affiche sur la page du tournoi, dans **Lancement**.
3. **Participants et inscriptions** :
   - **Solo** ou **Équipes**. Pour des équipes, indiquez le nombre de **titulaires** (minimum pour jouer) et le nombre maximum de **membres** (titulaires + remplaçants).
   - **Inscriptions ouvertes** (validées tout de suite) ou **sur validation** (vous acceptez chaque inscription).
   - **Nombre de places** : au-delà, les inscrits passent en **liste d'attente**.
   - **Check-in** (facultatif) : une plage horaire avant le début pendant laquelle chacun confirme sa présence.
   - **Champs demandés à l'inscription** : pseudo en jeu, rang, plateforme… (texte, nombre ou liste de choix, obligatoire ou non).
4. **Étapes** (voir ci-dessous), puis **Enregistrer**.

Les erreurs s'affichent sous le champ concerné, avec la correction attendue.

## Les étapes

Un tournoi est une suite d'étapes, chacune avec son format :

| Format                | Pour quoi                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------------- |
| Élimination simple    | Phase finale classique. Les meilleurs seeds sont exemptés si le nombre n'est pas une puissance de 2. |
| Double élimination    | Chacun peut perdre une fois : tableau principal, tableau des perdants, grande finale.                |
| Poules (round robin)  | Chacun rencontre tous les autres de sa poule.                                                        |
| Ronde suisse          | Beaucoup de participants, peu de temps : on affronte des adversaires au même score, sans revanche.   |
| FFA (chacun pour soi) | Plusieurs participants par match, des points selon la place (battle royale, course, jeu de société). |

Réglages de chaque étape :

- **Seeding** : automatique (tirage au sort) ou manuel (vous saisissez les seeds dans **Participants**, 1 = le meilleur).
- **Nombre de manches** (BO1, BO3, BO5…) et **BO particulier par tour** : par exemple `3:5` met la finale d'un arbre de 8 en BO5.
- Poules et suisse : **points** d'une victoire, d'un nul, d'une défaite ; nombre de **poules** ; nombre de **rondes** suisses.
- FFA : **points par place** (1er, 2e…), participants par match, nombre de manches.
- **Départage** en cas d'égalité de points, dans l'ordre choisi : confrontation directe, différence de manches, manches gagnées, Buchholz (force des adversaires). Le seed départage en dernier recours.
- Étapes suivantes : **qualification** depuis une étape précédente (poules, suisse ou FFA) : nombre de qualifiés par poule et placement — **croisé** (1er de A contre 2e de B) ou **par rang**.

Exemple : « Poules » (round robin, 4 poules) puis « Phase finale » (élimination simple, 2 qualifiés par poule, placement croisé).

## Tournois récurrents : modèles et duplication

- **Dupliquer** (liste des tournois) : crée un nouveau tournoi avec la même configuration et les mêmes étapes, sans les participants.
- **Enregistrer comme modèle** : garde la configuration de côté (non publiée). Ensuite, dans **Modèles**, **Créer un tournoi** à partir du modèle.

## Lancer le tournoi

Sur la page du tournoi, **Lancer le tournoi** :

- clôt les inscriptions et le check-in (les absents sont remplacés par la liste d'attente, voir [Inscriptions et check-in](inscriptions-et-check-in.md)) ;
- génère tous les matchs de toutes les étapes. Les places des étapes suivantes (« 1er de la poule A ») se remplissent quand les poules sont terminées.

Après le lancement, les étapes et le type de participants ne peuvent plus changer. Un tournoi non lancé peut être supprimé.
