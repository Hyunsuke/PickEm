import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, as, auditActions, hours, store } from '../helpers/api.js';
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

  it('compte sans pseudo : le nom public n’est jamais son e-mail', async () => {
    const id = await createTournament();
    await request(app).post(`/tournaments/${id}/registrations`).set(as('sanspseudo')).send({});
    const participant = docsOf(id, 'participants')[0]!;
    expect(participant.name).toBe('Joueur sansps');
    expect(JSON.stringify(participant)).not.toContain('@');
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

describe('équipes', () => {
  it('équipes : capitaine, invitation par lien, effectif maximum', async () => {
    const id = await createTournament({ participantType: 'team', teamSize: { min: 2, max: 3 } });
    const created = await request(app)
      .post(`/tournaments/${id}/registrations`)
      .set(as('cap'))
      .send({ teamName: 'Les Rapides' });
    const token = created.body.inviteToken;
    expect(token).toBeTruthy();

    for (const user of ['m1', 'm2']) {
      const res = await request(app)
        .post(`/tournaments/${id}/teams/join`)
        .set(as(user))
        .send({ token });
      expect(res.status).toBe(200);
    }
    const team = docsOf(id, 'participants')[0]!;
    expect(team.members.map((m: { role: string }) => m.role)).toEqual([
      'starter',
      'starter',
      'sub',
    ]);
    const full = await request(app)
      .post(`/tournaments/${id}/teams/join`)
      .set(as('m3'))
      .send({ token });
    expect(full.status).toBe(409);
  });

  it('un spectateur ne peut pas rejoindre une équipe avec le lien d’invitation', async () => {
    const id = await createTournament({ participantType: 'team', teamSize: { min: 2, max: 3 } });
    const { inviteToken: token } = (
      await request(app)
        .post(`/tournaments/${id}/registrations`)
        .set(as('cap'))
        .send({ teamName: 'Les Rapides' })
    ).body;
    const res = await request(app)
      .post(`/tournaments/${id}/teams/join`)
      .set(as('spectateur'))
      .send({ token });
    expect(res.status).toBe(403);
    expect(docsOf(id, 'participants')[0]!.memberIds).toEqual(['cap']);
  });

  it('le capitaine passe un membre remplaçant et peut le retirer ; un membre peut partir', async () => {
    const id = await createTournament({ participantType: 'team', teamSize: { min: 1, max: 3 } });
    const { inviteToken: token } = (
      await request(app)
        .post(`/tournaments/${id}/registrations`)
        .set(as('cap'))
        .send({ teamName: 'Nova' })
    ).body;
    await request(app).post(`/tournaments/${id}/teams/join`).set(as('m1')).send({ token });
    await request(app).post(`/tournaments/${id}/teams/join`).set(as('m2')).send({ token });
    const teamId = docsOf(id, 'participants')[0]!.id;

    const forbidden = await request(app)
      .put(`/tournaments/${id}/teams/${teamId}/members/m2`)
      .set(as('m1'))
      .send({ role: 'sub' });
    expect(forbidden.status).toBe(403);
    await request(app)
      .put(`/tournaments/${id}/teams/${teamId}/members/m1`)
      .set(as('cap'))
      .send({ role: 'starter' });
    await request(app).delete(`/tournaments/${id}/teams/${teamId}/members/m1`).set(as('cap'));
    await request(app).delete(`/tournaments/${id}/registrations/me`).set(as('m2'));
    const team = docsOf(id, 'participants')[0]!;
    expect(team.memberIds).toEqual(['cap']);
    expect(team.status).toBe('registered');
  });

  it('lien d’invitation invalide : message clair', async () => {
    const id = await createTournament({ participantType: 'team', teamSize: { min: 1, max: 3 } });
    const res = await request(app)
      .post(`/tournaments/${id}/teams/join`)
      .set(as('m1'))
      .send({ token: 'faux' });
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/capitaine/);
  });
});

describe('check-in', () => {
  it('à la clôture, les absents sont remplacés par la liste d’attente qui a fait son check-in', async () => {
    const id = await createTournament({
      registration: { mode: 'open', maxParticipants: 2 },
      checkIn: { opensAt: hours(-1), closesAt: hours(1) },
    });
    await register(id, ['u1', 'u2', 'u3', 'u4']);
    await request(app).post(`/tournaments/${id}/check-in`).set(as('u1'));
    await request(app).post(`/tournaments/${id}/check-in`).set(as('u4')); // en liste d'attente
    const res = await request(app).post(`/tournaments/${id}/check-in/close`).set(as('admin'));
    expect(res.status).toBe(200);
    const status = Object.fromEntries(docsOf(id, 'participants').map((p) => [p.name, p.status]));
    expect(status).toEqual({ U1: 'checked_in', U2: 'absent', U3: 'waitlist', U4: 'checked_in' });
  });

  it('check-in refusé en dehors de la plage horaire', async () => {
    const id = await createTournament({ checkIn: { opensAt: hours(0.5), closesAt: hours(1) } });
    await register(id, ['u1']);
    const res = await request(app).post(`/tournaments/${id}/check-in`).set(as('u1'));
    expect(res.status).toBe(409);
  });

  it('équipe : check-in refusé sans assez de titulaires', async () => {
    const id = await createTournament({
      participantType: 'team',
      teamSize: { min: 2, max: 3 },
      checkIn: { opensAt: hours(-1), closesAt: hours(1) },
    });
    await request(app)
      .post(`/tournaments/${id}/registrations`)
      .set(as('cap'))
      .send({ teamName: 'Solo' });
    const res = await request(app).post(`/tournaments/${id}/check-in`).set(as('cap'));
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/au moins 2 titulaires/);
  });
});
