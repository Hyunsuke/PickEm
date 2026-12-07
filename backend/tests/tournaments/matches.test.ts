import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, as, hours, store } from '../helpers/api.js';
import {
  createTournament,
  docsOf,
  matchAt as match,
  participantId,
  register,
  startedTournament,
} from './apiHelpers.js';

beforeEach(() => store.docs.clear());

describe('lancement', () => {
  it('le lancement génère l’arbre ; les exempts sont qualifiés d’office', async () => {
    const id = await startedTournament(3);
    const matches = docsOf(id, 'matches');
    expect(matches).toHaveLength(3);
    expect(matches.find((m) => m.bye)!.winnerId).toBe(participantId(id, 'U1'));
    expect(match(id, 2).slots[0].participantId).toBe(participantId(id, 'U1'));
    expect(store.docs.get(`tournaments/${id}`)!.status).toBe('ongoing');
  });

  it('les absents sont remplacés par la liste d’attente au lancement', async () => {
    const id = await createTournament({
      registration: { mode: 'open', maxParticipants: 2 },
      checkIn: { opensAt: hours(-1), closesAt: hours(1) },
    });
    await register(id, ['u1', 'u2', 'u3']);
    await request(app).post(`/tournaments/${id}/check-in`).set(as('u1'));
    await request(app).post(`/tournaments/${id}/check-in`).set(as('u3')); // en liste d'attente
    const res = await request(app).post(`/tournaments/${id}/start`).set(as('admin'));
    expect(res.status).toBe(200);
    const status = Object.fromEntries(docsOf(id, 'participants').map((p) => [p.name, p.status]));
    expect(status).toEqual({ U1: 'checked_in', U2: 'absent', U3: 'checked_in' });
  });

  it('il faut au moins 2 participants', async () => {
    const id = await createTournament();
    await register(id, ['u1']);
    const res = await request(app).post(`/tournaments/${id}/start`).set(as('admin'));
    expect(res.status).toBe(409);
    expect(docsOf(id, 'matches')).toHaveLength(0);
  });

  it('poules puis arbre : toutes les étapes sont générées, les places des qualifiés attendent les poules', async () => {
    const id = await createTournament({}, [
      { name: 'Poules', format: 'round_robin', settings: { groupCount: 2 } },
      {
        name: 'Phase finale',
        format: 'single_elimination',
        qualification: { fromPhase: 0, perGroup: 2, pairing: 'cross' },
      },
    ]);
    await register(id, ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8']);
    await request(app).post(`/tournaments/${id}/start`).set(as('admin'));
    const finalPhase = docsOf(id, 'phases').find((p) => p.name === 'Phase finale')!;
    const bracket = docsOf(id, 'matches').filter((m) => m.phaseId === finalPhase.id);
    expect(bracket).toHaveLength(3);
    expect(
      bracket.every((m) => m.slots.every((s: { participantId: null }) => s.participantId === null)),
    ).toBe(true);
    expect(docsOf(id, 'matches').filter((m) => m.phaseId !== finalPhase.id)).toHaveLength(12);
  });
});
