# Plateforme en ligne (Mac mini)

La plateforme tourne dans Docker sur un Mac mini, sur le port **6100**. À chaque merge sur `main`, la CI publie une nouvelle image et **Watchtower** l'installe toute seule en quelques minutes. Pourquoi ce choix : [ADR 0002](../docs/adr/0002-deploiement.md).

```text
merge sur main → CI : tests, puis image ghcr.io/hyunsuke/pickem:latest
                                              │
Mac mini : Watchtower vérifie toutes les 2 min ┘→ télécharge l'image → redémarre la plateforme
```

## Installation (une seule fois)

1. Installer **Docker Desktop** et activer, dans ses réglages, « Start Docker Desktop when you sign in » (redémarrage automatique avec le Mac). Le Mac ne doit pas se mettre en veille (Réglages Système → Économiseur d'énergie).
2. Vérifier que le port 6100 est libre (aucune ligne ne doit s'afficher) :
   ```bash
   lsof -nP -iTCP:6100 -sTCP:LISTEN
   ```
3. Récupérer ce dossier (`git clone` du dépôt, ou seulement `deploy/`), puis créer les secrets :
   ```bash
   cd deploy
   cp .env.example .env    # puis remplir avec les mêmes valeurs que backend/.env
   ```
4. Lancer :
   ```bash
   docker compose up -d
   ```
5. Ouvrir http://localhost:6100 (ou `http://<adresse du Mac mini>:6100` depuis le réseau local).

**Première publication de l'image** : un paquet GitHub est privé par défaut. Après le premier merge, le rendre public une fois (GitHub → profil → Packages → `pickem` → Package settings → Change visibility → Public). Sinon, Watchtower ne peut pas le télécharger.

## Au quotidien

Rien à faire : chaque merge sur `main` est en ligne quelques minutes après la fin de la CI.

| Besoin                                      | Commande (dans `deploy/`)                                                                             |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Voir l'état                                 | `docker compose ps`                                                                                   |
| Voir les journaux de la plateforme          | `docker compose logs -f pickem`                                                                       |
| Voir les mises à jour faites par Watchtower | `docker compose logs -f watchtower`                                                                   |
| Mettre à jour tout de suite                 | `docker compose pull && docker compose up -d`                                                         |
| Revenir à une version précise               | remplacer `latest` par l'identifiant du commit dans `docker-compose.yml`, puis `docker compose up -d` |
| Arrêter                                     | `docker compose down`                                                                                 |

## Tester l'image sur sa machine

```bash
docker build -t pickem:local .                       # à la racine du dépôt
docker run --rm -p 6100:6100 --env-file backend/.env pickem:local
```

Le site est alors sur http://localhost:6100 et l'API sur http://localhost:6100/api.
