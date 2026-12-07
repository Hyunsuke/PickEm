import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, as, auditActions, store } from '../helpers/api.js';
import { createTournament, docsOf, participantId, register } from './apiHelpers.js';

beforeEach(() => store.docs.clear());

describe('inscriptions', () => {
  it('tournoi sur invitation : code obligatoire pour s’inscrire', async () => {
    const id = await createTournament({ visibility: 'invite' });
    const code = (await request(app).get(`/tournaments/${id}/admin`).set(as('admin'))).body
      .inviteCode;
    expect(code).toBeTruthy();
    const refused = await request(app)
      .post(`/tournaments/${id}/registrations`)
      .set(as('u1'))
      .send({});
    expect(refused.status).toBe(403);
    const ok = await request(app)
      .post(`/tournaments/${id}/registrations`)
      .set(as('u1'))
      .send({ inviteCode: code });
    expect(ok.status).toBe(201);
  });

  it('places, liste d’attente et promotion quand quelqu’un se désinscrit', async () => {
    const id = await createTournament({ registration: { mode: 'open', maxParticipants: 2 } });
    await register(id, ['u1', 'u2', 'u3']);
    const status = () =>
      Object.fromEntries(docsOf(id, 'participants').map((p) => [p.name, p.status]));
    expect(status()).toEqual({ U1: 'registered', U2: 'registered', U3: 'waitlist' });

    await request(app).delete(`/tournaments/${id}/registrations/me`).set(as('u1'));
    expect(status()).toEqual({ U1: 'withdrawn', U2: 'registered', U3: 'registered' });
  });

  it('un spectateur doit passer joueur pour s’inscrire', async () => {
    const id = await createTournament();
    const res = await request(app)
      .post(`/tournaments/${id}/registrations`)
      .set(as('spectateur'))
      .send({});
    expect(res.status).toBe(403);
  });

  it('inscription sur validation par l’admin', async () => {
    const id = await createTournament({ registration: { mode: 'approval', maxParticipants: 8 } });
    await register(id, ['u1']);
    const pid = participantId(id, 'U1');
    expect(docsOf(id, 'participants')[0]!.status).toBe('pending');
    const res = await request(app)
      .post(`/tournaments/${id}/participants/${pid}/decision`)
      .set(as('admin'))
      .send({ decision: 'approve' });
    expect(res.body.status).toBe('registered');
    expect([...store.docs.keys()].some((k) => k.startsWith('notifications/'))).toBe(true);
  });

  it('champs personnalisés obligatoires et listes de choix', async () => {
    const id = await createTournament({
      customFields: [
        { key: 'pseudo', label: 'Pseudo en jeu', type: 'text', required: true },
        { key: 'rang', label: 'Rang', type: 'choice', choices: ['Or', 'Platine'] },
      ],
    });
    const res = await request(app)
      .post(`/tournaments/${id}/registrations`)
      .set(as('u1'))
      .send({ fields: { rang: 'Bronze' } });
    expect(res.status).toBe(400);
    expect(res.body.fields).toEqual({
      'fields.pseudo': '« Pseudo en jeu » est obligatoire',
      'fields.rang': 'Choisissez une valeur de la liste : Or, Platine',
    });
  });

  it('équipes : le capitaine inscrit l’équipe et reçoit un lien d’invitation', async () => {
    const id = await createTournament({ participantType: 'team', teamSize: { min: 2, max: 3 } });
    const refused = await request(app)
      .post(`/tournaments/${id}/registrations`)
      .set(as('cap'))
      .send({});
    expect(refused.body.fields).toEqual({ teamName: 'Nom d’équipe obligatoire' });
    const created = await request(app)
      .post(`/tournaments/${id}/registrations`)
      .set(as('cap'))
      .send({ teamName: 'Les Rapides' });
    expect(created.body.inviteToken).toBeTruthy();
    expect(docsOf(id, 'participants')[0]).toMatchObject({ name: 'Les Rapides', captainId: 'cap' });
    const mine = await request(app).get(`/tournaments/${id}/registrations/me`).set(as('cap'));
    expect(mine.body.inviteToken).toBe(created.body.inviteToken);
  });

  it('retirer un participant : sa place revient à la liste d’attente, c’est journalisé', async () => {
    const id = await createTournament({ registration: { mode: 'open', maxParticipants: 2 } });
    await register(id, ['u1', 'u2', 'u3']);
    await request(app)
      .post(`/tournaments/${id}/participants/${participantId(id, 'U1')}/disqualify`)
      .set(as('admin'))
      .send({ reason: 'Compte en double' });
    const status = Object.fromEntries(docsOf(id, 'participants').map((p) => [p.name, p.status]));
    expect(status).toEqual({ U1: 'rejected', U2: 'registered', U3: 'registered' });
    expect(auditActions()).toEqual(['participant_removed']);
  });
});
