import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createStartggConnector, parseStartggUrl } from '../../src/connectors/startgg/index.js';
import { StartggError } from '../../src/connectors/startgg/client.js';
import { toMatch, type RawSet } from '../../src/connectors/startgg/mapper.js';

// L'API start.gg est simulée : chaque appel à fetch renvoie la réponse suivante de la liste.
const fetchMock = vi.fn();
const reply = (body: unknown, status = 200) =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));

// Pas d'attente entre les requêtes pendant les tests.
const connector = () => createStartggConnector('test-token', { minIntervalMs: 0, retryDelayMs: 0 });

// Variables envoyées lors du n-ième appel à fetch.
const sentVariables = (call: number) =>
  JSON.parse(fetchMock.mock.calls[call]?.[1].body as string).variables;

beforeEach(() => vi.stubGlobal('fetch', fetchMock));
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

const summary = (id: number, slug: string) => ({
  id,
  name: 'Singles',
  slug: `tournament/lan-test/event/${slug}`,
  startAt: 1_767_225_600,
  videogame: { name: 'Jeu de combat' },
});

const set: RawSet = {
  id: 100,
  round: -2,
  fullRoundText: 'Losers Round 2',
  winnerId: 1,
  state: 3,
  startAt: null,
  phaseGroup: { displayIdentifier: 'A', phase: { id: 10 } },
  slots: [
    { entrant: { id: 1 }, standing: { stats: { score: { value: 2 } } } },
    { entrant: { id: 2 }, standing: { stats: { score: { value: 1 } } } },
  ],
  games: [
    {
      orderNum: 1,
      winnerId: 1,
      stage: { name: 'Arène' },
      selections: [
        { entrant: { id: 1 }, character: { name: 'Ninja' } },
        { entrant: { id: 2 }, character: { name: 'Robot' } },
      ],
    },
  ],
};

describe('parseStartggUrl', () => {
  it('lit le tournoi et l’event dans une URL complète', () => {
    expect(
      parseStartggUrl('https://www.start.gg/tournament/lan-test/event/singles/overview'),
    ).toEqual({ tournamentSlug: 'lan-test', eventSlug: 'singles' });
  });

  it('accepte une URL sans event', () => {
    expect(parseStartggUrl('start.gg/tournament/lan-test')).toEqual({
      tournamentSlug: 'lan-test',
      eventSlug: null,
    });
  });

  it('renvoie null pour un simple nom', () => {
    expect(parseStartggUrl('lan test')).toBeNull();
  });
});

describe('toMatch', () => {
  it('convertit un set en match avec scores, manches et personnages', () => {
    expect(toMatch(set)).toEqual({
      id: '100',
      phaseId: '10',
      group: 'A',
      round: -2,
      roundName: 'Losers Round 2',
      status: 'finished',
      startAt: null,
      winnerId: '1',
      forfeit: false,
      slots: [
        { participantId: '1', score: 2 },
        { participantId: '2', score: 1 },
      ],
      games: [
        {
          number: 1,
          winnerId: '1',
          map: 'Arène',
          stats: [
            { participantId: '1', key: 'character', value: 'Ninja' },
            { participantId: '2', key: 'character', value: 'Robot' },
          ],
        },
      ],
    });
  });

  it('marque un forfait quand start.gg donne un score de -1', () => {
    const dq = toMatch({
      ...set,
      slots: [
        { entrant: { id: 1 }, standing: { stats: { score: { value: 0 } } } },
        { entrant: { id: 2 }, standing: { stats: { score: { value: -1 } } } },
      ],
      games: null,
    });

    expect(dq.forfeit).toBe(true);
    expect(dq.slots[1]).toEqual({ participantId: '2', score: null });
    expect(dq.games).toEqual([]);
  });
});

describe('search', () => {
  it('cherche par URL et ne garde que l’event demandé', async () => {
    reply({
      data: {
        tournament: {
          name: 'LAN Test',
          events: [summary(1, 'singles'), summary(2, 'doubles')],
        },
      },
    });

    const results = await connector().search(
      'https://www.start.gg/tournament/lan-test/event/doubles',
    );

    expect(sentVariables(0)).toEqual({ slug: 'lan-test' });
    expect(results).toEqual([
      {
        externalId: '2',
        name: 'LAN Test – Singles',
        game: 'Jeu de combat',
        startAt: new Date(1_767_225_600_000),
        sourceUrl: 'https://www.start.gg/tournament/lan-test/event/doubles',
      },
    ]);
  });

  it('cherche par nom et liste les events de chaque tournoi', async () => {
    reply({ data: { tournaments: { nodes: [{ name: 'LAN Test', events: [summary(1, 's')] }] } } });

    const results = await connector().search('lan test');

    expect(sentVariables(0)).toEqual({ name: 'lan test' });
    expect(results.map((r) => r.externalId)).toEqual(['1']);
  });
});

describe('fetchTournament', () => {
  it('récupère l’event, les participants et toutes les pages de sets', async () => {
    reply({
      data: {
        event: {
          ...summary(1, 'singles'),
          state: 'ACTIVE',
          tournament: { name: 'LAN Test' },
          phases: [{ id: 10, name: 'Bracket', phaseOrder: 1, bracketType: 'DOUBLE_ELIMINATION' }],
        },
      },
    });
    reply({
      data: {
        event: {
          entrants: {
            pageInfo: { totalPages: 1 },
            nodes: [{ id: 1, name: 'Alpha', initialSeedNum: 1, standing: { placement: 1 } }],
          },
        },
      },
    });
    reply({ data: { event: { sets: { pageInfo: { totalPages: 2 }, nodes: [set] } } } });
    reply({
      data: { event: { sets: { pageInfo: { totalPages: 2 }, nodes: [{ ...set, id: 101 }] } } },
    });

    const tournament = await connector().fetchTournament('1');

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(sentVariables(3)).toMatchObject({ id: '1', page: 2 });
    expect(tournament).toMatchObject({
      externalId: '1',
      name: 'LAN Test – Singles',
      status: 'ongoing',
      sourceUrl: 'https://www.start.gg/tournament/lan-test/event/singles',
      phases: [{ id: '10', name: 'Bracket', order: 1, format: 'double_elimination' }],
      participants: [{ id: '1', name: 'Alpha', seed: 1, placement: 1 }],
    });
    expect(tournament.matches.map((m) => m.id)).toEqual(['100', '101']);
  });

  it('signale un event introuvable', async () => {
    reply({ data: { event: null } });

    await expect(connector().fetchTournament('999')).rejects.toMatchObject({ status: 404 });
  });
});

describe('client start.gg', () => {
  it('réessaie après une limite de requêtes', async () => {
    reply({ success: false, message: 'Rate limit exceeded - api-token' }, 429);
    reply({ data: { tournaments: { nodes: [] } } });

    await expect(connector().search('lan')).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('abandonne après plusieurs limites de requêtes', async () => {
    for (let i = 0; i < 4; i++) reply({ success: false, message: 'Rate limit exceeded' }, 429);

    await expect(connector().search('lan')).rejects.toThrow('limite les requêtes');
  });

  it('remonte les erreurs GraphQL', async () => {
    reply({ errors: [{ message: 'Query complexity too high' }] });

    await expect(connector().search('lan')).rejects.toThrow('Query complexity too high');
  });

  it('signale une panne réseau', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));

    await expect(connector().search('lan')).rejects.toThrow('ne répond pas');
  });

  it('refuse de démarrer sans jeton', () => {
    expect(() => createStartggConnector('')).toThrow('STARTGG_API_TOKEN');
  });
});
