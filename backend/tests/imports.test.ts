import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createFakeFirestore } from './helpers/fakeFirestore.js';
import type { Connector, ImportedTournament } from '../src/connectors/types.js';
import { StartggError } from '../src/connectors/startgg/client.js';

// Firebase et le connecteur sont simulés : aucun appel réseau.
const fake = vi.hoisted(() => ({
  store: undefined as ReturnType<typeof createFakeFirestore> | undefined,
}));
const verifyIdToken = vi.fn();
const connector = { source: 'startgg', search: vi.fn(), fetchTournament: vi.fn() };

vi.mock('../src/firebase.js', async () => {
  const { createFakeFirestore } = await import('./helpers/fakeFirestore.js');
  fake.store = createFakeFirestore();
  return { db: fake.store.db, auth: { verifyIdToken: (t: string) => verifyIdToken(t) } };
});
vi.mock('../src/connectors/index.js', () => ({
  getConnector: (source: string) => (source === 'startgg' ? (connector as Connector) : undefined),
}));

const { app } = await import('../src/app.js');
const { syncAllOngoing } = await import('../src/imports/sync.js');
const store = fake.store!;

const ADMIN = { Authorization: 'Bearer admin-token' };

const tournament = (status: ImportedTournament['status'] = 'ongoing'): ImportedTournament => ({
  externalId: '42',
  name: 'LAN Test – Singles',
  game: 'Jeu de combat',
  sourceUrl: 'https://www.start.gg/tournament/lan-test/event/singles',
  startAt: null,
  status,
  phases: [{ id: '10', name: 'Bracket', order: 1, format: 'double_elimination' }],
  participants: [
    { id: '1', name: 'Alpha', seed: 1, placement: null },
    { id: '2', name: 'Beta', seed: 2, placement: null },
  ],
  matches: [
    {
      id: '100',
      phaseId: '10',
      group: null,
      round: 1,
      roundName: 'Finale',
      status: 'ongoing',
      startAt: null,
      winnerId: null,
      forfeit: false,
      slots: [
        { participantId: '1', score: 0 },
        { participantId: '2', score: 0 },
      ],
      games: [],
    },
  ],
});

beforeEach(() => {
  store.docs.clear();
  vi.clearAllMocks();
  verifyIdToken.mockImplementation(async (token: string) => {
    if (token === 'admin-token') return { role: 'admin' };
    if (token === 'player-token') return { role: 'player' };
    throw new Error('jeton invalide');
  });
});

describe('protection des routes d’import', () => {
  it('refuse une requête sans jeton', async () => {
    const res = await request(app).get('/imports/search?q=lan');
    expect(res.status).toBe(401);
  });

  it('refuse un utilisateur qui n’est pas admin', async () => {
    const res = await request(app)
      .get('/imports/search?q=lan')
      .set({ Authorization: 'Bearer player-token' });
    expect(res.status).toBe(403);
  });

  it('refuse un jeton invalide', async () => {
    const res = await request(app).get('/imports/search?q=lan').set({ Authorization: 'Bearer x' });
    expect(res.status).toBe(401);
  });
});

describe('GET /imports/search', () => {
  it('renvoie les résultats du connecteur', async () => {
    connector.search.mockResolvedValue([{ externalId: '42', name: 'LAN Test' }]);

    const res = await request(app).get('/imports/search?q=lan').set(ADMIN);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ externalId: '42', name: 'LAN Test' }]);
    expect(connector.search).toHaveBeenCalledWith('lan');
  });

  it('exige un texte de recherche', async () => {
    const res = await request(app).get('/imports/search').set(ADMIN);
    expect(res.status).toBe(400);
  });

  it('refuse une source inconnue', async () => {
    const res = await request(app).get('/imports/search?q=lan&source=autre').set(ADMIN);
    expect(res.status).toBe(400);
  });

  it('renvoie 502 quand start.gg échoue', async () => {
    connector.search.mockRejectedValue(new StartggError('start.gg ne répond pas'));

    const res = await request(app).get('/imports/search?q=lan').set(ADMIN);

    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: 'start.gg ne répond pas' });
  });
});

describe('POST /imports', () => {
  it('enregistre le tournoi, ses phases, participants et matchs', async () => {
    connector.fetchTournament.mockResolvedValue(tournament());

    const res = await request(app).post('/imports').set(ADMIN).send({ externalId: '42' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ tournamentId: 'startgg-42' });
    expect(store.docs.get('tournaments/startgg-42')).toMatchObject({
      name: 'LAN Test – Singles',
      source: 'startgg',
      readOnly: true,
      visibility: 'public',
      externalId: '42',
      sourceUrl: 'https://www.start.gg/tournament/lan-test/event/singles',
      syncError: null,
    });
    expect(store.docs.get('tournaments/startgg-42/phases/10')).toMatchObject({ name: 'Bracket' });
    expect(store.docs.get('tournaments/startgg-42/participants/2')).toMatchObject({ name: 'Beta' });
    expect(store.docs.get('tournaments/startgg-42/matches/100')).toMatchObject({ phaseId: '10' });
  });

  it('réécrit tout lors d’un réimport, même des données inchangées', async () => {
    connector.fetchTournament.mockResolvedValue(tournament());
    await request(app).post('/imports').set(ADMIN).send({ externalId: '42' });
    store.docs.delete('tournaments/startgg-42/matches/100');

    await request(app).post('/imports').set(ADMIN).send({ externalId: '42' });

    expect(store.docs.get('tournaments/startgg-42/matches/100')).toBeDefined();
  });

  it('exige un externalId', async () => {
    const res = await request(app).post('/imports').set(ADMIN).send({});
    expect(res.status).toBe(400);
  });

  it('n’enregistre rien si start.gg échoue pendant l’import', async () => {
    connector.fetchTournament.mockRejectedValue(new StartggError('start.gg ne répond pas'));

    const res = await request(app).post('/imports').set(ADMIN).send({ externalId: '42' });

    expect(res.status).toBe(502);
    expect(store.docs.size).toBe(0);
  });
});

describe('synchronisation', () => {
  beforeEach(async () => {
    connector.fetchTournament.mockResolvedValue(tournament());
    await request(app).post('/imports').set(ADMIN).send({ externalId: '42' });
  });

  it('met à jour un match modifié chez la source', async () => {
    const updated = tournament();
    updated.matches[0]!.winnerId = '1';
    connector.fetchTournament.mockResolvedValue(updated);

    const res = await request(app).post('/imports/startgg-42/sync').set(ADMIN);

    expect(res.status).toBe(200);
    expect(store.docs.get('tournaments/startgg-42/matches/100')).toMatchObject({ winnerId: '1' });
  });

  it('ne réécrit que les documents qui ont changé', async () => {
    const before = store.writeCount();
    const updated = tournament();
    updated.matches[0]!.winnerId = '1';
    connector.fetchTournament.mockResolvedValue(updated);

    await request(app).post('/imports/startgg-42/sync').set(ADMIN);

    // Le match modifié + le document du tournoi (lastSyncedAt).
    expect(store.writeCount() - before).toBe(2);
  });

  it('garde les données et note l’erreur si start.gg ne répond pas (mode dégradé)', async () => {
    connector.fetchTournament.mockRejectedValue(new StartggError('start.gg ne répond pas'));

    const res = await request(app).post('/imports/startgg-42/sync').set(ADMIN);

    expect(res.status).toBe(502);
    expect(store.docs.get('tournaments/startgg-42')).toMatchObject({
      name: 'LAN Test – Singles',
      syncError: 'start.gg ne répond pas',
    });
    expect(store.docs.get('tournaments/startgg-42/matches/100')).toBeDefined();
  });

  it('efface l’erreur à la synchro suivante réussie', async () => {
    connector.fetchTournament.mockRejectedValueOnce(new StartggError('start.gg ne répond pas'));
    await request(app).post('/imports/startgg-42/sync').set(ADMIN);

    await syncAllOngoing();

    expect(store.docs.get('tournaments/startgg-42')).toMatchObject({ syncError: null });
  });

  it('ne synchronise pas automatiquement les tournois terminés', async () => {
    connector.fetchTournament.mockResolvedValue(tournament('finished'));
    await request(app).post('/imports/startgg-42/sync').set(ADMIN);
    connector.fetchTournament.mockClear();

    await syncAllOngoing();

    expect(connector.fetchTournament).not.toHaveBeenCalled();
  });

  it('renvoie 404 pour un tournoi qui n’a pas été importé', async () => {
    const res = await request(app).post('/imports/inconnu/sync').set(ADMIN);
    expect(res.status).toBe(404);
  });
});
