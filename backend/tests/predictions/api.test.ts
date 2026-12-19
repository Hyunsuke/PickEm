import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, as, hours, store } from '../helpers/api.js';
import {
  createTournament,
  matchAt,
  participantId,
  register,
  startedTournament,
} from '../tournaments/apiHelpers.js';
import { flushCrowd } from '../../src/predictions/store.js';

beforeEach(() => store.docs.clear());

const predict = (id: string, matchId: string, user: string, body: object) =>
  request(app).put(`/tournaments/${id}/predictions/${matchId}`).set(as(user)).send(body);
const result = (id: string, matchId: string, scores: [number, number]) =>
  request(app)
    .put(`/tournaments/${id}/matches/${matchId}/result`)
    .set(as('admin'))
    .send({ scores });
const prediction = (id: string, user: string, matchId: string) =>
  store.docs.get(`predictions/${id}_${user}_${matchId}`) as Record<string, any>;
const standings = (id: string) =>
  store.docs.get(`tournaments/${id}/live/standings`) as Record<string, any>;
const history = () =>
  [...store.docs.entries()].filter(([k]) => k.startsWith('pointsHistory/')).map(([, v]) => v);

describe('pronostiquer un match', () => {
  it('tout utilisateur connecté pronostique le vainqueur et le score exact', async () => {
    const id = await startedTournament(); // élimination simple à 4, BO3
    const semi = matchAt(id, 1, 0);
    const u1 = participantId(id, 'U1');

    const res = await predict(id, semi.id, 'spectateur', {
      winnerId: u1,
      score: { winner: 2, loser: 1 },
    });
    expect(res.status).toBe(200);
    expect(prediction(id, 'spectateur', semi.id)).toMatchObject({
      winnerId: u1,
      outcome: 'pending',
    });
    expect((await predict(id, semi.id, 'fan', { winnerId: u1 })).status).toBe(200);
    expect(
      (await request(app).put(`/tournaments/${id}/predictions/${semi.id}`).send({ winnerId: u1 }))
        .status,
    ).toBe(401);
  });

  it('refuse un participant absent du match ou un score impossible en BO3', async () => {
    const id = await startedTournament();
    const semi = matchAt(id, 1, 0);
    const outsider = participantId(id, 'U2'); // joue l'autre demi-finale
    const wrong = await predict(id, semi.id, 'fan', { winnerId: outsider });
    expect(wrong.status).toBe(400);
    expect(wrong.body.fields.winnerId).toBeDefined();

    const u1 = participantId(id, 'U1');
    const score = await predict(id, semi.id, 'fan', {
      winnerId: u1,
      score: { winner: 3, loser: 0 },
    });
    expect(score.status).toBe(400);
    expect(score.body.fields.score).toBe('Score attendu : 2-0 à 2-1');
  });

  it('verrouillé sur l’horloge du serveur : après l’heure de début ou une fois le match appelé', async () => {
    const id = await startedTournament();
    const [semi1, semi2] = [matchAt(id, 1, 0), matchAt(id, 1, 1)];
    await request(app)
      .patch(`/tournaments/${id}/matches/${semi1.id}`)
      .set(as('admin'))
      .send({ startAt: hours(-1) });
    const late = await predict(id, semi1.id, 'fan', { winnerId: participantId(id, 'U1') });
    expect(late.status).toBe(409);
    expect(late.body.error).toContain('fermés');

    await request(app).post(`/tournaments/${id}/matches/${semi2.id}/call`).set(as('admin'));
    expect((await predict(id, semi2.id, 'fan', { winnerId: participantId(id, 'U2') })).status).toBe(
      409,
    );
  });

  it('tournoi lancé après son heure de début : le 1er tour reste ouvert jusqu’à l’appel du match', async () => {
    const id = await createTournament();
    await register(id, ['u1', 'u2', 'u3', 'u4']);
    const tournament = store.docs.get(`tournaments/${id}`) as Record<string, unknown>;
    tournament.startAt = hours(-1); // l'admin lance en retard
    await request(app).post(`/tournaments/${id}/start`).set(as('admin'));

    const first = matchAt(id, 1, 0);
    expect(first.startAt).toBeNull();
    const [a, b] = first.slots.map((s: { participantId: string }) => s.participantId);
    expect((await predict(id, first.id, 'fan', { winnerId: a })).status).toBe(200);
    await request(app).post(`/tournaments/${id}/matches/${first.id}/call`).set(as('admin'));
    expect((await predict(id, first.id, 'fan', { winnerId: b })).status).toBe(409);
  });

  it('tournoi lancé avant son heure de début : le 1er tour reprend cette heure', async () => {
    const id = await startedTournament();
    const startAt = (store.docs.get(`tournaments/${id}`) as Record<string, unknown>).startAt;
    expect(matchAt(id, 1, 0).startAt).toEqual(startAt);
  });

  it('répartition du public, sans relire les pronostics à chaque vote', async () => {
    const id = await startedTournament();
    const semi = matchAt(id, 1, 0);
    const [u1, u4] = [participantId(id, 'U1'), participantId(id, 'U4')];
    await predict(id, semi.id, 'a', { winnerId: u1 });
    await predict(id, semi.id, 'b', { winnerId: u1 });
    await predict(id, semi.id, 'c', { winnerId: u4 });
    await flushCrowd();
    expect(store.docs.get(`tournaments/${id}/crowd/${semi.id}`)).toMatchObject({
      total: 3,
      shares: [
        { participantId: u1, votes: 2, percent: 67 },
        { participantId: u4, votes: 1, percent: 33 },
      ],
    });
  });
});

describe('points et classements', () => {
  it('points croissants dans l’arbre, bonus score exact, classement du tournoi et général', async () => {
    const id = await startedTournament();
    const semi = matchAt(id, 1, 0);
    const [u1, u4] = [participantId(id, 'U1'), participantId(id, 'U4')];
    await store.db.collection('users').doc('fan').set({ displayName: 'Le Fan' });
    await predict(id, semi.id, 'fan', { winnerId: u1, score: { winner: 2, loser: 1 } });
    await predict(id, semi.id, 'rival', { winnerId: u4 });

    await result(id, semi.id, [2, 1]);
    expect(prediction(id, 'fan', semi.id)).toMatchObject({
      outcome: 'correct',
      points: 15,
      exact: true,
    });
    expect(prediction(id, 'rival', semi.id)).toMatchObject({ outcome: 'wrong', points: 0 });

    // Finale : barème × 2 (deuxième tour de l'arbre).
    await result(id, matchAt(id, 1, 1).id, [2, 0]);
    const final = matchAt(id, 2);
    await predict(id, final.id, 'rival', { winnerId: u1 });
    await result(id, final.id, [2, 0]);
    expect(prediction(id, 'rival', final.id)).toMatchObject({ outcome: 'correct', points: 20 });

    expect(standings(id).rows.map((r: any) => [r.rank, r.name, r.points])).toEqual([
      [1, 'Joueur rival', 20],
      [2, 'Le Fan', 15],
    ]);
    expect(store.docs.get('leaderboard/general')).toMatchObject({
      players: 2,
      rows: [
        { userId: 'rival', points: 20 },
        { userId: 'fan', points: 15 },
      ],
    });
  });

  it('correction de score : points recalculés en cascade et historique', async () => {
    const id = await startedTournament();
    const semi = matchAt(id, 1, 0);
    const u1 = participantId(id, 'U1');
    await predict(id, semi.id, 'fan', { winnerId: u1 });
    await result(id, semi.id, [2, 0]);
    expect(prediction(id, 'fan', semi.id).points).toBe(10);
    expect(history()).toEqual([]); // gagner des points n'est pas une correction

    await result(id, semi.id, [0, 2]); // l'admin corrige : U4 gagnait
    expect(prediction(id, 'fan', semi.id)).toMatchObject({ outcome: 'wrong', points: 0 });
    expect(history()).toEqual([
      expect.objectContaining({ userId: 'fan', before: 10, after: 0, matchId: semi.id }),
    ]);
    expect(standings(id).totals.fan.points).toBe(0);
  });

  it('le classement additionne pronostics et Pick’em', async () => {
    const id = await startedTournament();
    const u1 = participantId(id, 'U1');
    await request(app)
      .post(`/tournaments/${id}/pickems`)
      .set(as('admin'))
      .send({ questionId: 'winner', points: 50, closesAt: hours(1) });
    await request(app)
      .put(`/tournaments/${id}/pickems/winner/answer`)
      .set(as('fan'))
      .send({ answer: u1 });
    await predict(id, matchAt(id, 1, 0).id, 'fan', { winnerId: u1 });

    await result(id, matchAt(id, 1, 0).id, [2, 0]);
    await result(id, matchAt(id, 1, 1).id, [2, 0]);
    await result(id, matchAt(id, 2).id, [2, 0]); // U1 gagne le tournoi
    expect(standings(id).totals.fan).toMatchObject({ points: 60, correct: 2 });
  });
});

describe('mise à jour par différence', () => {
  it('après résultats, corrections et nouveaux pronostics, les totaux égalent la somme des pronostics', async () => {
    const id = await startedTournament();
    const [semi1, semi2] = [matchAt(id, 1, 0), matchAt(id, 1, 1)];
    const [u1, u4, u2] = [
      participantId(id, 'U1'),
      participantId(id, 'U4'),
      participantId(id, 'U2'),
    ];
    await predict(id, semi1.id, 'a', { winnerId: u1, score: { winner: 2, loser: 0 } });
    await predict(id, semi1.id, 'b', { winnerId: u4 });
    await result(id, semi1.id, [2, 0]);
    // Pronostic arrivé après la notation d'un autre match.
    await predict(id, semi2.id, 'a', { winnerId: u2 });
    await predict(id, semi2.id, 'c', { winnerId: u2 });
    await result(id, semi2.id, [0, 2]);
    await result(id, semi1.id, [1, 2]); // correction : U4 gagnait
    await result(id, matchAt(id, 2).id, [2, 1]);

    const docs = [...store.docs.entries()]
      .filter(([k]) => k.startsWith(`predictions/${id}_`))
      .map(([, v]) => v as Record<string, any>);
    const expected: Record<string, number> = {};
    for (const p of docs) expected[p.userId] = (expected[p.userId] ?? 0) + p.points;
    const totals = standings(id).totals as Record<string, { points: number }>;
    expect(Object.fromEntries(Object.entries(totals).map(([u, t]) => [u, t.points]))).toEqual(
      expected,
    );
  });
});

describe('barème (admin)', () => {
  it('valide le barème et recalcule les points déjà gagnés', async () => {
    const id = await startedTournament();
    const semi = matchAt(id, 1, 0);
    await predict(id, semi.id, 'fan', { winnerId: participantId(id, 'U1') });
    await result(id, semi.id, [2, 0]);

    const invalid = await request(app)
      .put(`/tournaments/${id}/predictions/scoring`)
      .set(as('admin'))
      .send({ winnerPoints: -1, exactScoreBonus: 5, bracketPoints: 10, roundGrowth: 9 });
    expect(invalid.status).toBe(400);
    expect(Object.keys(invalid.body.fields)).toEqual(['winnerPoints', 'roundGrowth']);

    const ok = await request(app)
      .put(`/tournaments/${id}/predictions/scoring`)
      .set(as('admin'))
      .send({ winnerPoints: 30, exactScoreBonus: 5, bracketPoints: 10, roundGrowth: 1 });
    expect(ok.status).toBe(200);
    expect(prediction(id, 'fan', semi.id).points).toBe(30);
    expect(
      (await request(app).put(`/tournaments/${id}/predictions/scoring`).set(as('u1')).send({}))
        .status,
    ).toBe(403);
  });
});
