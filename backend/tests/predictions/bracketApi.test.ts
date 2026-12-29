import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, as, hours, store } from '../helpers/api.js';
import { seasonOf } from '../../src/predictions/seasons.js';
import { matchAt, participantId, register, createTournament } from '../tournaments/apiHelpers.js';

beforeEach(() => store.docs.clear());

const doc = (path: string) => store.docs.get(path) as Record<string, any>;
const setMode = (id: string, body: object, user = 'admin') =>
  request(app).put(`/tournaments/${id}/predictions/modes`).set(as(user)).send(body);
const sendBracket = (id: string, user: string, picks: object, phase = 'phase1') =>
  request(app)
    .put(`/tournaments/${id}/predictions/brackets/${phase}`)
    .set(as(user))
    .send({ picks });
const result = (id: string, matchId: string, scores: [number, number]) =>
  request(app)
    .put(`/tournaments/${id}/matches/${matchId}/result`)
    .set(as('admin'))
    .send({ scores });

/** Élimination simple à 4 en BO3, seeds 1 à 4, lancée avec ce mode de pronostic. */
async function started(mode: string) {
  const id = await createTournament({}, [
    { name: 'Arbre', format: 'single_elimination', settings: { bestOf: 3, seeding: 'manual' } },
  ]);
  await register(id, ['u1', 'u2', 'u3', 'u4']);
  for (const n of [1, 2, 3, 4]) {
    await request(app)
      .put(`/tournaments/${id}/participants/${participantId(id, `U${n}`)}`)
      .set(as('admin'))
      .send({ seed: n });
  }
  expect((await setMode(id, { mode })).status).toBe(200);
  await request(app).post(`/tournaments/${id}/start`).set(as('admin'));
  const [semi1, semi2, final] = [matchAt(id, 1, 0).id, matchAt(id, 1, 1).id, matchAt(id, 2).id];
  const [u1, u2, u4] = ['U1', 'U2', 'U4'].map((name) => participantId(id, name)) as string[];
  return { id, semi1, semi2, final, u1: u1!, u2: u2!, u4: u4! };
}

describe('mode de pronostic', () => {
  it('réservé à l’admin, avant le lancement, et seulement pour un arbre', async () => {
    const id = await createTournament({}, [
      { name: 'Poules', format: 'round_robin' },
      {
        name: 'Finale',
        format: 'single_elimination',
        qualification: { fromPhase: 0, perGroup: 2 },
      },
    ]);
    expect((await setMode(id, { mode: 'both' }, 'u1')).status).toBe(403);
    expect((await setMode(id, { mode: 'tout' })).status).toBe(400);
    const wrong = await setMode(id, { mode: 'match', phases: { phase1: 'bracket' } });
    expect(wrong.status).toBe(400);
    expect(wrong.body.fields['phases.phase1']).toBeDefined();
    expect((await setMode(id, { mode: 'match', phases: { phase2: 'both' } })).status).toBe(200);

    await register(id, ['u1', 'u2', 'u3', 'u4']);
    await request(app).post(`/tournaments/${id}/start`).set(as('admin'));
    expect((await setMode(id, { mode: 'match' })).status).toBe(409);
    // Les qualifiés ne sont pas connus : l'arbre n'est pas encore ouvert.
    const early = await sendBracket(id, 'fan', {}, 'phase2');
    expect(early.status).toBe(409);
    expect(early.body.error).toContain('pas encore connus');
  });

  it('refuse l’arbre en mode match, et le match seul en mode arbre', async () => {
    const a = await started('match');
    expect((await sendBracket(a.id, 'fan', {})).status).toBe(409);
    const b = await started('bracket');
    const single = await request(app)
      .put(`/tournaments/${b.id}/predictions/${b.semi1}`)
      .set(as('fan'))
      .send({ winnerId: b.u1 });
    expect(single.status).toBe(409);
  });

  it('refuse un tournoi importé', async () => {
    const { id } = await started('match');
    doc(`tournaments/${id}`).readOnly = true;
    expect((await setMode(id, { mode: 'both' })).status).toBe(409);
  });
});

describe('arbre complet', () => {
  it('exige tous les matchs et refuse un vainqueur impossible', async () => {
    const { id, semi1, semi2, final, u1, u2, u4 } = await started('bracket');
    const partial = await sendBracket(id, 'fan', { [semi1]: u1 });
    expect(partial.status).toBe(400);
    expect(partial.body.fields.picks).toBe('Il manque 2 matchs');
    // u4 est éliminé par le premier choix : il ne peut pas gagner la finale.
    const impossible = await sendBracket(id, 'fan', { [semi1]: u1, [semi2]: u2, [final]: u4 });
    expect(impossible.status).toBe(400);
    const ok = await sendBracket(id, 'fan', { [semi1]: u1, [semi2]: u2, [final]: u1, faux: u1 });
    expect(ok.body.picks).toEqual({ [semi1]: u1, [semi2]: u2, [final]: u1 });
  });

  it('se verrouille au premier match de la phase, sur l’horloge du serveur', async () => {
    const { id, semi1, semi2, final, u1, u2 } = await started('bracket');
    const picks = { [semi1]: u1, [semi2]: u2, [final]: u1 };
    await request(app)
      .patch(`/tournaments/${id}/matches/${semi2}`)
      .set(as('admin'))
      .send({ startAt: hours(-1) });
    expect((await sendBracket(id, 'fan', picks)).status).toBe(409);
  });

  it('points croissants, correction de score, badges et classement de la saison', async () => {
    const { id, semi1, semi2, final, u1, u2, u4 } = await started('both');
    const fan = { [semi1]: u1, [semi2]: u2, [final]: u1 };
    await sendBracket(id, 'fan', fan);
    await sendBracket(id, 'rival', { [semi1]: u4, [semi2]: u2, [final]: u2 });
    await sendBracket(id, 'autre', { [semi1]: u4, [semi2]: u2, [final]: u4 });

    await result(id, semi1, [2, 0]);
    const live = () => doc(`tournaments/${id}/live/standings`);
    expect(live().totals.fan).toMatchObject({ points: 10, correct: 1 });
    expect(live().totals.rival).toMatchObject({ points: 0, wrong: 1 });
    expect(live().badges).toEqual({});

    await result(id, semi2, [2, 0]);
    await result(id, final, [2, 1]);
    expect(live().totals.fan).toMatchObject({ points: 40, correct: 3 }); // 10 + 10 + 20
    expect(doc(`predictions/${id}_fan_bracket_phase1`)).toMatchObject({
      outcome: 'scored',
      points: 40,
      wrong: 0,
    });
    expect(live().badges.fan).toEqual(['perfect_bracket', 'best']);

    const season = seasonOf(new Date(hours(2)));
    expect(doc('leaderboard/general').seasons).toEqual([season]);
    for (const board of ['general', `season_${season}`]) {
      expect(doc(`leaderboard/${board}`).rows[0]).toMatchObject({
        userId: 'fan',
        points: 40,
        title: 'perfect_bracket',
      });
      expect(doc(`leaderboard/${board}`).badges.fan).toEqual({ perfect_bracket: 1, best: 1 });
    }

    // La finale est corrigée : u2 gagne. Points, historique et badges suivent.
    await result(id, final, [1, 2]);
    expect(live().totals.fan.points).toBe(20);
    expect(live().totals.rival.points).toBe(30);
    expect(live().badges.fan).toEqual(['podium']);
    expect(live().badges.rival).toEqual(['best']);
    const history = [...store.docs.entries()]
      .filter(([key]) => key.startsWith('pointsHistory/'))
      .map(([, value]) => value as Record<string, any>);
    expect(history).toHaveLength(2);
    expect(history.find((h) => h.userId === 'fan')).toMatchObject({ before: 20, after: 0 });
    expect(history.find((h) => h.userId === 'rival')).toMatchObject({ before: 0, after: 20 });
  });
});
