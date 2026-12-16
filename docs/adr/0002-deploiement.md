# 0002 — Déploiement : Docker, GitHub Container Registry et Watchtower sur un Mac mini

- **Statut** : acceptée
- **Date** : 2026-12-17

## Contexte

Le sujet exige une plateforme en ligne, mise à jour **automatiquement à chaque merge sur la branche principale**, avec un hébergement gratuit au choix. Contrainte technique : la synchronisation start.gg tourne dans l'API toutes les 2 minutes, il faut donc un serveur **allumé en permanence** (pas un hébergement qui met le serveur en veille ou le lance à la demande).

## Options étudiées

| Option                                            | Pour                                     | Contre                                                                               |
| ------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------ |
| Hébergeurs gratuits (Render, Railway, Fly.io…)    | Rien à installer                         | Mise en veille ou heures limitées dans l'offre gratuite : la synchro s'arrêterait    |
| Firebase Hosting + Cloud Functions                | Même fournisseur que la base             | Functions demandent l'offre payante ; la synchro devrait devenir une tâche planifiée |
| **Mac mini d'un membre de l'équipe, avec Docker** | Gratuit, toujours allumé, contrôle total | Dépend d'une machine personnelle et de sa connexion                                  |

## Décision

- **Une seule image Docker** : l'API Express sert aussi le site (fichiers statiques). Une seule origine, un seul port (**6100**), l'API sous `/api`.
- **La CI construit l'image** à chaque merge sur `main`, après les contrôles, et la publie sur **GitHub Container Registry** (`ghcr.io/hyunsuke/pickem:latest`), pour processeurs Intel et Apple Silicon.
- Sur le Mac mini, **Docker Compose** lance la plateforme et **Watchtower** (fork maintenu `nickfedor/watchtower`, l'original étant archivé et incompatible avec Docker 29), qui vérifie toutes les 2 minutes s'il existe une nouvelle image et redémarre la plateforme avec.
- Les secrets (Firebase, start.gg) restent sur le Mac mini, dans `deploy/.env` : jamais dans l'image ni dans le dépôt.

**Pourquoi** : Docker, Docker Compose et GitHub Actions sont des outils **déjà utilisés dans nos projets précédents** ; la machine est disponible et gratuite ; tout est automatique une fois installé (merge → image → mise à jour en quelques minutes) ; le même conteneur tourne partout, y compris sur nos machines pour tester.

**Port 6100** : aucun service de macOS ne l'utilise (macOS utilise notamment 88, 445, 548, 631, 3283, 5000, 5353, 5900 et 7000 pour le partage, l'impression, AirPlay et le partage d'écran), et les navigateurs ne le bloquent pas (contrairement à 6000 ou 6665–6669).

## Conséquences

- Mode d'emploi : [deploy/README.md](../../deploy/README.md).
- La plateforme n'est en ligne que si le Mac mini est allumé, Docker lancé et la connexion active. Pour un accès depuis l'extérieur du réseau local, il faut ouvrir le port 6100 sur la box ou passer par un tunnel.
- Retour arrière possible : chaque image a aussi l'étiquette de son commit.
- Les règles Firestore et les données de démo sont déployées par un autre job de la CI (voir le README, « Déploiement continu »).
