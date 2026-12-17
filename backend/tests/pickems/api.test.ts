import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, as, auditActions, hours, store } from '../helpers/api.js';
import { matchAt, participantId, startedTournament } from '../tournaments/apiHelpers.js';

beforeEach(() => store.docs.clear());

const question = (id: string, questionId: string) =>
  store.docs.get(`tournaments/${id}/pickems/${questionId}`) as Record<string, any>;
const answer = (id: string, questionId: string, user: string) =>
  store.docs.get(`pickemAnswers/${id}_${questionId}_${user}`) as Record<string, any>;
const notifications = () =>
  [...store.docs.entries()].filter(([k]) => k.startsWith('notifications/')).map(([, v]) => v);

async function create(id: string, questionId: string, closesAt = hours(1), points = 10) {
  return request(app)
    .post(`/tournaments/${id}/pickems`)
    .set(as('admin'))
    .send({ questionId, points, closesAt });
}

const reply = (id: string, questionId: string, user: string, value: unknown) =>
  request(app)
    .put(`/tournaments/${id}/pickems/${questionId}/answer`)
    .set(as(user))
    .send({ answer: value });

/** Joue le tournoi (4 joueurs, BO3) : U1 bat U4, U2 bat U3, puis `champion` gagne la finale. */
async function playAll(id: string, finalScores: [number, number] = [2, 0]) {
  for (const position of [0, 1]) {
    await request(app)
      .put(`/tournaments/${id}/matches/${matchAt(id, 1, position).id}/result`)
      .set(as('admin'))
      .send({ scores: [2, 1] });
  }
  await request(app)
    .put(`/tournaments/${id}/matches/${matchAt(id, 2).id}/result`)
    .set(as('admin'))
    .send({ scores: finalScores });
}

describe('création des questions (admin)', () => {
  it('ne propose que les questions résolubles et refuse les autres', async () => {
    const id = await startedTournament();
    const available = await request(app)
      .get(`/tournaments/${id}/pickems/available`)
      .set(as('admin'));
    const ids = available.body.map((q: { id: string }) => q.id);
    // Le jeu de test déclare « character » (liste) et « kills » (nombre).
    expect(ids).toEqual(
      expect.arrayContaining(['winner', 'most_picked-character', 'top_stat-kills', 'final_sweep']),
    );
    expect(ids).not.toContain('top_n-8'); // seulement 4 participants

    const refused = await create(id, 'top_n-8');
    expect(refused.status).toBe(400);
    expect(refused.body.fields.questionId).toBeDefined();

    expect((await create(id, 'winner')).status).toBe(201);
    expect((await create(id, 'winner')).status).toBe(409);
    expect(question(id, 'winner')).toMatchObject({ status: 'open', points: 10 });
    expect(auditActions()).toContain('pickem_created');

    const after = await request(app).get(`/tournaments/${id}/pickems/available`).set(as('admin'));
    expect(after.body.map((q: { id: string }) => q.id)).not.toContain('winner');
  });

  it('réservé aux admins', async () => {
    const id = await startedTournament();
    expect(
      (await request(app).get(`/tournaments/${id}/pickems/available`).set(as('u1'))).status,
    ).toBe(403);
    const res = await request(app)
      .post(`/tournaments/${id}/pickems`)
      .set(as('u1'))
      .send({ questionId: 'winner', points: 10, closesAt: hours(1) });
    expect(res.status).toBe(403);
  });
});

describe('réponses', () => {
  it('tout utilisateur connecté répond avant la clôture, réponse vérifiée', async () => {
    const id = await startedTournament();
    await create(id, 'winner');
    const u2 = participantId(id, 'U2');

    expect((await reply(id, 'winner', 'spectateur', u2)).status).toBe(200);
    expect((await reply(id, 'winner', 'u1', u2)).status).toBe(200);
    expect(answer(id, 'winner', 'spectateur')).toMatchObject({ answer: u2, outcome: 'pending' });

    const wrong = await reply(id, 'winner', 'u1', 'personne');
    expect(wrong.status).toBe(400);
    expect(wrong.body.fields.answer).toBe('Choisissez un participant du tournoi');
    expect(
      (await request(app).put(`/tournaments/${id}/pickems/winner/answer`).send({})).status,
    ).toBe(401);
  });

  it('clôture sur l’horloge du serveur : plus de réponse après la date', async () => {
    const id = await startedTournament();
    const past = await create(id, 'winner', hours(-1));
    expect(past.status).toBe(400); // une question déjà close au moment de la poser
    expect(past.body.fields.closesAt).toBeDefined();

    await create(id, 'winner', hours(1));
    // Le temps passe : la date de clôture est dépassée.
    await store.db
      .collection('tournaments')
      .doc(id)
      .collection('pickems')
      .doc('winner')
      .set({ closesAt: new Date(Date.now() - 60_000) }, { merge: true });
    const res = await reply(id, 'winner', 'u1', participantId(id, 'U1'));
    expect(res.status).toBe(409);
    expect(res.body.error).toContain('clos');
  });
});

describe('résolution automatique', () => {
  it('à la fin du tournoi : bonne réponse, points, taux de réussite, journal', async () => {
    const id = await startedTournament();
    await create(id, 'winner');
    await create(id, 'final_sweep', hours(1), 5);
    const [u1, u2] = [participantId(id, 'U1'), participantId(id, 'U2')];
    await reply(id, 'winner', 'fan1', u1);
    await reply(id, 'winner', 'fan2', u2);
    await reply(id, 'final_sweep', 'fan1', true);

    await playAll(id, [2, 0]); // U1 gagne la finale 2-0
    expect(question(id, 'winner')).toMatchObject({
      status: 'resolved',
      correctAnswer: [u1],
      stats: { answers: 2, correct: 1 },
    });
    expect(answer(id, 'winner', 'fan1')).toMatchObject({ outcome: 'correct', points: 10 });
    expect(answer(id, 'winner', 'fan2')).toMatchObject({ outcome: 'wrong', points: 0 });
    expect(answer(id, 'final_sweep', 'fan1')).toMatchObject({ outcome: 'correct', points: 5 });
    expect(auditActions()).toContain('pickem_resolved');
  });

  it('correction d’un score après la fin : points recalculés et journalisés', async () => {
    const id = await startedTournament();
    await create(id, 'winner');
    const [u1, u2] = [participantId(id, 'U1'), participantId(id, 'U2')];
    await reply(id, 'winner', 'fan1', u1);
    await playAll(id, [2, 0]);
    expect(answer(id, 'winner', 'fan1').outcome).toBe('correct');

    // L'admin corrige la finale : U2 gagne finalement.
    await request(app)
      .put(`/tournaments/${id}/matches/${matchAt(id, 2).id}/result`)
      .set(as('admin'))
      .send({ scores: [1, 2] });
    expect(question(id, 'winner').correctAnswer).toEqual([u2]);
    expect(answer(id, 'winner', 'fan1')).toMatchObject({ outcome: 'wrong', points: 0 });
    expect(auditActions().filter((a) => a === 'pickem_resolved')).toHaveLength(2);
  });

  it('donnée absente : question annulée et participants prévenus', async () => {
    const id = await startedTournament();
    await create(id, 'most_picked-character');
    await reply(id, 'most_picked-character', 'fan1', 'Ryu');

    await playAll(id); // aucun personnage saisi dans les résultats
    expect(question(id, 'most_picked-character')).toMatchObject({
      status: 'cancelled',
      cancelReason: 'Aucune donnée relevée pour cette statistique',
    });
    expect(answer(id, 'most_picked-character', 'fan1')).toMatchObject({
      outcome: 'void',
      points: 0,
    });
    expect(notifications()).toContainEqual(
      expect.objectContaining({ userId: 'fan1', type: 'pickem_cancelled' }),
    );
    expect(auditActions()).toContain('pickem_cancelled');
  });

  it('tournoi qui n’est plus terminé après une correction : Pick’em de nouveau en attente', async () => {
    const id = await startedTournament();
    await create(id, 'winner');
    await reply(id, 'winner', 'fan1', participantId(id, 'U1'));
    await playAll(id, [2, 0]);
    expect(answer(id, 'winner', 'fan1').outcome).toBe('correct');

    // L'admin corrige une demi-finale : la finale n'a plus les bons joueurs, elle est effacée.
    await request(app)
      .put(`/tournaments/${id}/matches/${matchAt(id, 1, 0).id}/result`)
      .set(as('admin'))
      .send({ scores: [0, 2] });
    expect(question(id, 'winner')).toMatchObject({ status: 'open', correctAnswer: null });
    expect(answer(id, 'winner', 'fan1')).toMatchObject({ outcome: 'pending', points: 0 });
  });

  it('question posée sur un tournoi déjà terminé : résolue tout de suite', async () => {
    const id = await startedTournament();
    await playAll(id);
    await create(id, 'count-forfeits', hours(1));
    expect(question(id, 'count-forfeits')).toMatchObject({ status: 'resolved', correctAnswer: 0 });
  });
});
