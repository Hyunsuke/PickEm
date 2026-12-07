# Guide du développeur de connecteurs

Un **connecteur** permet d'importer les tournois d'une plateforme externe (start.gg aujourd'hui). Il récupère les données de la plateforme et les convertit au format de PickEm. Le reste du produit (pages, synchronisation, pronostics, Pick'em, classements) fonctionne alors sans savoir d'où viennent les données.

**Brancher une nouvelle plateforme ne demande de modifier aucun fichier du cœur** : on crée un dossier dans `backend/src/connectors/` et on ajoute une ligne dans la liste des connecteurs.

## 1. L'interface d'un connecteur

Fichier : [`backend/src/connectors/types.ts`](../../backend/src/connectors/types.ts).

```ts
export interface Connector {
  /** Valeur stockée dans le champ `source` du tournoi, ex. 'startgg'. */
  source: string;
  /** Recherche par nom, ou à partir d'une URL collée par l'admin. */
  search(text: string): Promise<SearchResult[]>;
  /** Récupère toutes les données d'un tournoi. */
  fetchTournament(externalId: string): Promise<ImportedTournament>;
}
```

| Méthode           | Reçoit                                 | Renvoie                                                                                                                       |
| ----------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `search`          | Le texte tapé par l'admin (nom ou URL) | Les tournois importables : `externalId`, `name`, `game`, `startAt`, `sourceUrl`.                                              |
| `fetchTournament` | Un `externalId` renvoyé par `search`   | Le tournoi complet (`ImportedTournament`) : infos générales, phases, participants, matchs avec leurs manches et statistiques. |

## 2. Correspondance avec le modèle de la plateforme

Le format complet est décrit dans [le modèle de données](../technique/modele-donnees.md). Les points à respecter :

| Donnée PickEm               | Règle                                                                                                                                        |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Identifiants (`id`)         | Ceux de la source, **convertis en texte**. Ils deviennent les id des documents Firestore : une synchro réécrit donc les mêmes documents.     |
| Dates                       | Objets `Date` (ou `null` si inconnues).                                                                                                      |
| `status`                    | `'upcoming'`, `'ongoing'` ou `'finished'`.                                                                                                   |
| `phases[].format`           | `'single_elimination'`, `'double_elimination'`, `'round_robin'`, `'swiss'`, `'ffa'`, ou `'other'` si le format n'est pas reconnu.            |
| `matches[].round`           | Numéro du tour. **Négatif = tableau des perdants** en double élimination.                                                                    |
| `matches[].group`           | Poule du match dans sa phase. Une phase sans poules en a une seule (par exemple `'1'`).                                                      |
| `matches[].slots`           | Un emplacement par participant (2 en duel, plus en FFA), avec son score.                                                                     |
| `matches[].forfeit`         | `true` en cas de forfait ou de disqualification.                                                                                             |
| `games[].stats`             | Statistiques par manche : `{ participantId, key, value }`. Clé connue : `character` (personnage joué). Les Pick'em s'appuient dessus.        |
| `sourceUrl`                 | Lien vers la page publique du tournoi. **Obligatoire** : il est affiché sur la plateforme (données externes = lien vers la source).          |
| Donnée absente de la source | `null`, ou liste vide. **Ne jamais inventer de valeur** : le constructeur de Pick'em ne propose que les questions dont les données existent. |

Règles à respecter :

- **Données publiques uniquement**, en respectant les conditions d'utilisation de la plateforme.
- Aucune clé ou jeton dans le code : une variable dans `backend/.env`, documentée dans `backend/.env.example`.

## 3. Synchronisation

Le connecteur n'a **rien à faire** pour la synchronisation : c'est `backend/src/imports/sync.ts` qui s'en charge pour tous les connecteurs.

- Toutes les 2 minutes, chaque tournoi importé non terminé est récupéré à nouveau avec `fetchTournament`.
- Seuls les documents qui ont changé sont réécrits dans Firestore.
- Si `fetchTournament` lève une erreur, les données déjà en base sont gardées, le message est enregistré dans `syncError` et affiché sur la page du tournoi, puis la synchro suivante réessaie.

Le connecteur doit donc simplement **lever une erreur avec un message clair** quand la plateforme échoue. Utilisez `HttpError` (`backend/src/errors.ts`) pour choisir le code renvoyé à l'admin : `502` quand la plateforme ne répond pas ou refuse, `404` quand le tournoi n'existe pas.

## 4. Limites de requêtes des API

Chaque plateforme limite le nombre de requêtes. Le connecteur doit les respecter lui-même. Le client start.gg ([`startgg/client.ts`](../../backend/src/connectors/startgg/client.ts)) montre une façon simple de le faire :

1. **Espacer les requêtes** : une variable `nextSlot` retient l'heure à laquelle la prochaine requête a le droit de partir (750 ms d'écart pour 80 requêtes par minute).
2. **Réessayer** quand la plateforme répond « trop de requêtes » (code 429) : attendre de plus en plus longtemps, 3 fois au maximum, puis lever une erreur.
3. **Paginer** les grandes listes, avec une taille de page qui reste sous les limites de la plateforme.

`getConnector` ne crée **qu'une seule instance** de chaque connecteur : la limite est donc partagée entre les imports, les synchros et les recherches.

## 5. Tutoriel : créer un connecteur simple

Exemple avec une plateforme fictive, **ExempleTournois**, dont l'API publique répond en JSON :

- `GET https://api.exemple-tournois.org/tournaments?name=<texte>` → liste de tournois ;
- `GET https://api.exemple-tournois.org/tournaments/<id>` → un tournoi complet.

Réponse de `GET /tournaments/<id>` :

```json
{
  "id": 7,
  "title": "Coupe du printemps",
  "game": "Échecs",
  "url": "https://exemple-tournois.org/t/7",
  "start": "2027-03-20T14:00:00Z",
  "finished": true,
  "players": [
    { "id": 1, "nickname": "Alpha", "seed": 1, "rank": 1 },
    { "id": 2, "nickname": "Beta", "seed": 2, "rank": 2 }
  ],
  "games": [{ "id": 50, "round": 1, "player1": 1, "player2": 2, "score1": 1, "score2": 0 }]
}
```

### Étape 1 : la conversion (fonction pure)

`backend/src/connectors/exemple/mapper.ts` :

```ts
import type { ImportedTournament, SearchResult } from '../types.js';

// Forme brute renvoyée par l'API (seulement les champs utilisés).
export interface RawTournament {
  id: number;
  title: string;
  game: string;
  url: string;
  start: string | null;
  finished: boolean;
  players: { id: number; nickname: string; seed: number | null; rank: number | null }[];
  games: {
    id: number;
    round: number;
    player1: number;
    player2: number;
    score1: number | null;
    score2: number | null;
  }[];
}

export function toSearchResult(raw: RawTournament): SearchResult {
  return {
    externalId: String(raw.id),
    name: raw.title,
    game: raw.game,
    startAt: raw.start ? new Date(raw.start) : null,
    sourceUrl: raw.url,
  };
}

export function toTournament(raw: RawTournament): ImportedTournament {
  return {
    ...toSearchResult(raw),
    status: raw.finished ? 'finished' : 'ongoing',
    // Cette plateforme n'a qu'une phase par tournoi : on en crée une.
    phases: [{ id: 'main', name: 'Tournoi', order: 1, format: 'single_elimination' }],
    participants: raw.players.map((player) => ({
      id: String(player.id),
      name: player.nickname,
      seed: player.seed,
      placement: player.rank,
    })),
    matches: raw.games.map((game) => {
      const winner =
        game.score1 == null || game.score2 == null || game.score1 === game.score2
          ? null
          : game.score1 > game.score2
            ? game.player1
            : game.player2;
      return {
        id: String(game.id),
        phaseId: 'main',
        group: '1',
        round: game.round,
        roundName: `Tour ${game.round}`,
        status: winner ? 'finished' : 'upcoming',
        startAt: null,
        winnerId: winner ? String(winner) : null,
        forfeit: false,
        slots: [
          { participantId: String(game.player1), score: game.score1 },
          { participantId: String(game.player2), score: game.score2 },
        ],
        games: [], // pas de détail des manches sur cette plateforme
      };
    }),
  };
}
```

### Étape 2 : le connecteur

`backend/src/connectors/exemple/index.ts` :

```ts
import { HttpError } from '../../errors.js';
import type { Connector } from '../types.js';
import { toSearchResult, toTournament, type RawTournament } from './mapper.js';

const API_URL = 'https://api.exemple-tournois.org';

async function get<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`);
  } catch {
    throw new HttpError(502, 'ExempleTournois ne répond pas');
  }
  if (res.status === 404) throw new HttpError(404, 'Tournoi introuvable sur ExempleTournois');
  if (!res.ok) throw new HttpError(502, `ExempleTournois a refusé la requête (HTTP ${res.status})`);
  return (await res.json()) as T;
}

export function createExempleConnector(): Connector {
  return {
    source: 'exemple',

    async search(text) {
      // URL collée : https://exemple-tournois.org/t/7
      const id = text.match(/exemple-tournois\.org\/t\/(\d+)/)?.[1];
      if (id) return [toSearchResult(await get<RawTournament>(`/tournaments/${id}`))];

      const list = await get<RawTournament[]>(`/tournaments?name=${encodeURIComponent(text)}`);
      return list.map(toSearchResult);
    },

    async fetchTournament(externalId) {
      return toTournament(await get<RawTournament>(`/tournaments/${externalId}`));
    },
  };
}
```

Cette API fictive n'a pas de limite de requêtes. Si la vôtre en a, reprenez le principe de `startgg/client.ts` (section 4).

### Étape 3 : l'enregistrer

Dans `backend/src/connectors/index.ts`, ajouter **une ligne** :

```ts
const CONNECTORS: Record<string, () => Connector> = {
  startgg: () => createStartggConnector(process.env.STARTGG_API_TOKEN),
  exemple: () => createExempleConnector(),
};
```

Puis ajouter le nom affiché dans `SOURCE_LABELS` (`frontend/src/lib/types.ts`) : `exemple: 'ExempleTournois'`.

C'est tout : la recherche (`GET /imports/search?source=exemple&q=…`), l'import, la synchronisation, le mode dégradé et l'affichage du lien vers la source fonctionnent déjà.

### Étape 4 : les tests

Les tests ne doivent **jamais** appeler la vraie API : on remplace `fetch` par un faux. `backend/tests/connectors/exemple.test.ts` :

```ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createExempleConnector } from '../../src/connectors/exemple/index.js';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);
afterEach(() => fetchMock.mockReset());

const raw = {
  id: 7,
  title: 'Coupe du printemps',
  game: 'Échecs',
  url: 'https://exemple-tournois.org/t/7',
  start: null,
  finished: true,
  players: [
    { id: 1, nickname: 'Alpha', seed: 1, rank: 1 },
    { id: 2, nickname: 'Beta', seed: 2, rank: 2 },
  ],
  games: [{ id: 50, round: 1, player1: 1, player2: 2, score1: 1, score2: 0 }],
};

describe('connecteur ExempleTournois', () => {
  it('convertit un tournoi', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(raw)));

    const tournament = await createExempleConnector().fetchTournament('7');

    expect(tournament.matches[0]).toMatchObject({ winnerId: '1', status: 'finished' });
    expect(tournament.participants).toHaveLength(2);
  });

  it('signale un tournoi introuvable', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 404 }));

    await expect(createExempleConnector().fetchTournament('999')).rejects.toMatchObject({
      status: 404,
    });
  });
});
```

Lancer uniquement ce test : `cd backend && npx vitest run tests/connectors/exemple.test.ts`.

### Étape 5 : vérifier

1. `npm test` à la racine : tous les tests passent.
2. Lancer l'API et le web, se connecter avec un compte admin, aller sur « Importer un tournoi » et chercher un tournoi de la nouvelle plateforme (le choix de la source dans la page reste à ajouter quand il y aura deux connecteurs : aujourd'hui la page utilise start.gg).
3. Ouvrir la page du tournoi importé : le lien vers la source et la date de mise à jour s'affichent.

## Pour aller plus loin

Le connecteur start.gg ([`backend/src/connectors/startgg/`](../../backend/src/connectors/startgg/)) est un exemple complet : API GraphQL, jeton, limites de requêtes, pagination, manches et personnages joués.
