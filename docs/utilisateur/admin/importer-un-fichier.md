# Importer un fichier (participants, seeds, résultats)

_Pour les administrateurs._ Page du tournoi → **Import de fichier**.

Un fichier CSV ou JSON permet d'ajouter d'un coup des participants et leurs seeds, ou d'enregistrer les résultats d'un tournoi joué hors ligne.

## Comment faire

1. **Fichier CSV ou JSON** : choisissez le fichier.
2. **Vérifier et voir l'aperçu** : rien n'est encore enregistré. L'aperçu liste :
   - les **erreurs**, avec leur ligne (CSV) ou leur position (JSON) et la correction attendue ;
   - les participants **ajoutés** et **modifiés** (même nom qu'un participant existant : son seed et ses champs sont mis à jour) ;
   - les **résultats** qui seront enregistrés.
3. S'il n'y a pas d'erreur : **Importer**. Sinon, corrigez le fichier et recommencez.
4. **Imports précédents** : le dernier import peut être **annulé** (retour à l'état d'avant).

Les participants s'importent **avant** le lancement, les résultats **après** (les matchs doivent exister). Les résultats importés ont exactement le même effet qu'une saisie : l'arbre avance, les classements et les pronostics sont mis à jour. Ils sont appliqués **dans l'ordre du fichier** : une ligne de finale peut suivre les lignes des demi-finales qui la qualifient.

## Format CSV

Une ligne d'en-tête, puis une ligne par participant ou par résultat. Séparateur virgule ou point-virgule ; les listes sont séparées par `|`. Les colonnes inutiles peuvent être omises.

| Colonne                        | Pour         | Contenu                                                                            |
| ------------------------------ | ------------ | ---------------------------------------------------------------------------------- |
| `type`                         | tous         | `participant` ou `result`                                                          |
| `name`                         | participant  | Nom du joueur ou de l'équipe (obligatoire)                                         |
| `seed`                         | participant  | Seed (1 = le meilleur), facultatif                                                 |
| `members`                      | participant  | Équipes : membres séparés par `\|` (nombre compris entre le minimum et le maximum) |
| `field:<clé>`                  | participant  | Valeur d'un champ personnalisé, ex. `field:rang`                                   |
| `phase`                        | result       | Nom de l'étape (facultatif s'il n'y en a qu'une)                                   |
| `participant1`, `participant2` | result       | Les deux participants du duel                                                      |
| `score1`, `score2`             | result       | Manches gagnées par chacun, dans le même ordre                                     |
| `ranking`                      | result (FFA) | Noms dans l'ordre d'arrivée, séparés par `\|`                                      |

Exemple : [`docs/exemples/import-participants.csv`](../../exemples/import-participants.csv).

```csv
type,name,seed,members,field:rang
participant,Les Rapides,1,Alice|Bruno|Chloé,Or
participant,Team Nova,2,David|Emma|Farid,Platine
```

```csv
type,phase,participant1,participant2,score1,score2,ranking
result,Poules,Les Rapides,Team Nova,2,1,
result,Manche FFA,,,,,Les Rapides|Kraken|Team Nova
```

## Format JSON

```json
{
  "participants": [
    {
      "name": "Les Rapides",
      "seed": 1,
      "members": ["Alice", "Bruno", "Chloé"],
      "fields": { "rang": "Or" }
    }
  ],
  "results": [
    { "phase": "Arbre", "participants": ["Les Rapides", "Kraken"], "scores": [2, 0] },
    { "phase": "FFA", "ranking": ["Les Rapides", "Kraken", "Team Nova"] }
  ]
}
```

Exemple complet : [`docs/exemples/import-resultats.json`](../../exemples/import-resultats.json) (à importer après les participants du CSV d'exemple, dans un tournoi en élimination simple dont l'étape s'appelle « Arbre », seeding manuel).

## Erreurs fréquentes

| Message                                       | Que faire                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------ |
| « Participant … inconnu dans ce tournoi »     | Le nom doit être écrit comme sur la plateforme (la casse ne compte pas). |
| « Aucun match entre … »                       | Ce duel n'existe pas (encore) : vérifiez l'étape et l'ordre des lignes.  |
| « En BO3, le vainqueur doit avoir 2 manches » | Les scores sont en manches gagnées, pas en points.                       |
| « Lancez le tournoi… »                        | Les résultats s'importent après le lancement.                            |
