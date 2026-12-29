# Temps réel : du résultat à l'écran

Ce document explique comment un résultat saisi arrive en direct chez tous les spectateurs : diffusion, mise à jour des classements, dashboard, et ce qui se passe en cas de coupure.

## En bref

Il n'y a **pas de WebSocket maison**. L'API écrit dans Firestore, et chaque client **écoute** les documents qu'il affiche (`onSnapshot`) : Firestore lui envoie chaque changement. Les clients ne font aucune requête en boucle.

```mermaid
sequenceDiagram
  participant S as Source (admin, joueurs, start.gg, simulateur)
  participant A as API Express
  participant F as Firestore
  participant C as Clients (page, dashboard, groupes)
  C->>F: onSnapshot (tournoi, matchs, classements…)
  S->>A: résultat
  A->>A: vérification (rôle, format du score)
  A->>F: match enregistré
  F-->>C: nouveau score
  A->>F: onResultsChanged : arbre, Pick'em, points, classements
  F-->>C: arbre, points et classements à jour
  A-->>S: 200
```

Pourquoi ce choix : voir l'[ADR 0001](../adr/0001-stack-technique.md). Deux règles en découlent :

- **Les clients lisent, seule l'API écrit.** `firestore.rules` refuse toute écriture directe.
- **Un calcul est fait une fois, sur le serveur**, puis diffusé. Mille spectateurs lisent le même classement déjà calculé.

## 1. Diffusion d'un résultat

Un résultat arrive par la saisie de l'admin, la double confirmation des joueurs, un litige tranché, un forfait, un import de fichier, la synchronisation start.gg ou le simulateur. **Tous** finissent par `onResultsChanged(tournamentId)` ([code](../../backend/src/results/onResultsChanged.ts)) :

1. `refreshTournament` : l'arbre avance, les qualifiés sont recalculés ;
2. `resolvePickems` : les questions du tournoi sont résolues ;
3. `resolvePredictions` : les points, puis les classements.

Une seule chaîne tourne à la fois **par tournoi** (`oneAtATime`). Deux résultats simultanés sont traités l'un après l'autre : un calcul parti d'un état ancien ne peut pas écraser le plus récent. Cette file est en mémoire, donc **une seule instance de l'API** doit tourner.

**Tournois start.gg** : l'API interroge start.gg toutes les 2 minutes, car start.gg ne prévient pas des changements. Un résultat importé peut donc avoir jusqu'à 2 minutes de retard sur la source ; il est ensuite diffusé comme les autres. Si start.gg ne répond plus, les dernières données restent affichées avec leur date (voir [architecture.md](architecture.md#connecteurs)).

## 2. Mise à jour des classements

| Classement    | Document écouté                    | Mis à jour                                   |
| ------------- | ---------------------------------- | -------------------------------------------- |
| Tournoi       | `tournaments/{id}/live/standings`  | À chaque résultat                            |
| Général       | `leaderboard/general`              | À chaque résultat                            |
| Saison        | `leaderboard/season_{2026-2027}`   | À chaque résultat d'un tournoi de la saison  |
| Groupe d'amis | l'un des trois documents ci-dessus | En même temps que lui, calculé par le client |

- **Par différence** : seuls les pronostics des matchs qui ont changé sont relus. Le coût d'un résultat ne dépend pas du nombre de matchs déjà joués. Détail dans [pronostics.md](pronostics.md#stockage-et-api-storets-routests).
- **Arbres complets** : ils ne changent plus après le début de la phase. L'API les garde en mémoire, et ne réécrit chacun qu'à la fin de la phase.
- **Groupes** : le document contient les totaux de chaque pronostiqueur (`totals`). La page du groupe ne garde que ses membres et recalcule les rangs. Un résultat met donc à jour tous les groupes **sans aucune écriture par groupe**.
- **Correction d'un score** : la même chaîne repart, les points sont recalculés et la différence est notée dans `pointsHistory`.

## 3. Vote du public

Quand le public vote en masse, la répartition (« 67 % Alpha ») n'est pas recalculée à chaque vote mais **au plus une fois par seconde et par match** (`scheduleCrowd`). Le dernier vote est toujours compté.

Le verrouillage ne dépend pas de la diffusion : l'API compare l'heure de début à **sa propre horloge** au moment du vote. Un écran en retard peut encore afficher le formulaire, mais le vote est refusé (409).

## 4. Pronostics des amis

Les pronostics des autres ne sont **pas** lisibles dans Firestore, sinon on pourrait les copier avant le match. La page du groupe les demande à l'API (`GET /groups/:id/predictions/:tournamentId`), qui ne renvoie que ceux des matchs verrouillés. La page écoute le statut des matchs, et refait cette demande quand l'un d'eux change (une seule fois si plusieurs changent dans la même seconde).

## 5. Dashboard

`/dashboard/{id}` est public et ne fait qu'écouter :

| Zone                     | Source                                                              |
| ------------------------ | ------------------------------------------------------------------- |
| Matchs, arbre, poules    | `LiveTournament` : le tournoi et ses phases, participants et matchs |
| Meilleurs pronostiqueurs | `live/standings` et `leaderboard/general`                           |
| Ce que pense le public   | `crowd/{matchId}`                                                   |
| Pick'em                  | `pickems/{questionId}`                                              |

Pour les lecteurs d'écran, les changements sont **regroupés** : au plus une annonce toutes les 15 secondes.

## 6. Coupures et reprise

| Panne                          | Ce que voit le spectateur                                                                                                                                                    |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Son réseau est coupé           | Les dernières données restent à l'écran. Le SDK Firebase se reconnecte seul et reçoit l'état actuel.                                                                         |
| Il recharge hors ligne         | Rien ne s'affiche : le cache est en mémoire seulement.                                                                                                                       |
| L'API est arrêtée              | L'affichage continue (Firestore répond toujours), mais voter ou saisir un score échoue avec un message.                                                                      |
| L'API s'arrête en plein calcul | Le score est enregistré, mais l'arbre ou les points peuvent attendre. La chaîne recalcule tout l'écart au résultat suivant, ou quand l'admin enregistre à nouveau le barème. |
| Quota Firestore épuisé         | Plus de lecture ni d'écriture jusqu'à la remise à zéro du quota.                                                                                                             |

## Utiliser l'écoute dans une page

```svelte
<script lang="ts">
  import { page } from '$app/state';
  import { LiveTournament } from '#lib/live.svelte.ts';

  const live = new LiveTournament();
  // watch() renvoie la fonction d'arrêt : $effect l'appelle quand on quitte la page.
  $effect(() => live.watch(page.params.id!));
</script>
```

- **Toujours arrêter l'écoute** (renvoyer la fonction depuis `$effect`), sinon elle continue de consommer des lectures.
- Dans une requête, reprendre le filtre des règles (ex. `where('userId', '==', uid)`), sinon Firestore la refuse en entier.
- N'écouter que le nécessaire : chaque document modifié compte **une lecture par client connecté**.

## Délais et limites

- **Démo locale seulement** : l'émulateur utilise HTTP/1.1, et Chrome limite alors à 6 connexions par serveur. Avec beaucoup d'onglets ou de rechargements, une page peut attendre une trentaine de secondes. Firestore en ligne utilise HTTP/2 et n'a pas cette limite.

- **Mesuré** ([tests-de-charge.md](tests-de-charge.md)) : environ 0,4 s pour un résultat ordinaire, 2,7 s (médiane) quand 500 personnes ont pronostiqué le match. La diffusion s'y ajoute.
- **Quota gratuit** : 50 000 lectures par jour. Avec 100 spectateurs connectés, un document modifié coûte 100 lectures. Pour développer, utiliser `npm run demo` (émulateur, aucun quota).
- **Taille des classements** : un document Firestore est limité à 1 Mio et 40 000 entrées d'index. Un classement contient plusieurs totaux par pronostiqueur, et chacun est indexé : d'après notre estimation (non mesurée), la limite serait atteinte vers **1 000 pronostiqueurs** sur un tournoi. Avant un tel événement, désactiver l'index des champs `totals`, `predictionTotals`, `bracketTotals`, `pickemTotals`, `badges` et `scored` (console Firebase → Firestore → Index → Champ unique → Exemptions, collections `live` et `leaderboard`). Aucune requête n'utilise ces index.
