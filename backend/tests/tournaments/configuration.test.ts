import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, as, store } from '../helpers/api.js';
import { createGame, createTournament, docsOf, tournamentBody } from './apiHelpers.js';

beforeEach(() => store.docs.clear());

describe('création de tournoi', () => {
  it('valide la configuration (adresse obligatoire en présentiel, taille d’équipe)', async () => {
    const gameId = await createGame();
    const res = await request(app)
      .post('/tournaments')
      .set(as('admin'))
      .send(tournamentBody(gameId, { location: { mode: 'onsite' }, participantType: 'team' }));
    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty(['location.address']);
    expect(res.body.fields).toHaveProperty(['teamSize']);
  });

  it('jeu inconnu : erreur sur le champ du jeu', async () => {
    const res = await request(app)
      .post('/tournaments')
      .set(as('admin'))
      .send(tournamentBody('inconnu'));
    expect(res.body.fields).toEqual({ gameId: 'Jeu introuvable' });
  });

  it('crée un tournoi interne au format commun', async () => {
    const id = await createTournament();
    expect(store.docs.get(`tournaments/${id}`)).toMatchObject({
      source: 'internal',
      readOnly: false,
      status: 'upcoming',
      game: 'Jeu de combat',
    });
  });

  it('enregistre les étapes et relie les qualifications', async () => {
    const id = await createTournament({}, [
      { name: 'Poules', format: 'round_robin', settings: { groupCount: 2 } },
      {
        name: 'Finale',
        format: 'single_elimination',
        qualification: { fromPhase: 0, perGroup: 2, pairing: 'cross' },
      },
    ]);
    const phases = docsOf(id, 'phases').sort((a, b) => a.order - b.order);
    expect(phases.map((p) => p.name)).toEqual(['Poules', 'Finale']);
    expect(phases[1]!.qualification).toEqual({
      fromPhaseId: phases[0]!.id,
      perGroup: 2,
      pairing: 'cross',
    });
    expect(phases[0]!.settings.bestOf).toBe(1);
  });

  it('refuse une étape qualificative mal configurée', async () => {
    const id = await createTournament();
    const res = await request(app)
      .put(`/tournaments/${id}/phases`)
      .set(as('admin'))
      .send([
        { name: 'Arbre', format: 'single_elimination' },
        {
          name: 'Finale',
          format: 'single_elimination',
          qualification: { fromPhase: 0, perGroup: 2 },
        },
      ]);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/poules, suisse ou FFA/);
  });

  it('refuse un BO pair', async () => {
    const id = await createTournament();
    const res = await request(app)
      .put(`/tournaments/${id}/phases`)
      .set(as('admin'))
      .send([{ name: 'Arbre', format: 'single_elimination', settings: { bestOf: 2 } }]);
    expect(res.body.fields['0.settings.bestOf']).toMatch(/impair/);
  });

  it('duplique un tournoi et crée un modèle', async () => {
    const id = await createTournament();
    const res = await request(app)
      .post(`/tournaments/${id}/duplicate`)
      .set(as('admin'))
      .send({ name: 'Modèle LAN', asTemplate: true });
    expect(res.status).toBe(201);
    expect(store.docs.get(`tournaments/${res.body.id}`)).toMatchObject({
      isTemplate: true,
      name: 'Modèle LAN',
    });
    expect(docsOf(res.body.id, 'phases')).toHaveLength(1);
  });

  it('tournoi sur invitation : un code est généré, lisible par l’admin seulement', async () => {
    const id = await createTournament({ visibility: 'invite' });
    const code = (await request(app).get(`/tournaments/${id}/admin`).set(as('admin'))).body
      .inviteCode;
    expect(code).toBeTruthy();
    expect((await request(app).get(`/tournaments/${id}/admin`).set(as('u1'))).status).toBe(403);
    expect(store.docs.get(`tournaments/${id}`)).not.toHaveProperty('inviteCode');
  });

  it('supprime un tournoi pas encore lancé', async () => {
    const id = await createTournament();
    expect((await request(app).delete(`/tournaments/${id}`).set(as('admin'))).status).toBe(204);
    expect(store.docs.has(`tournaments/${id}`)).toBe(false);
    expect(docsOf(id, 'phases')).toHaveLength(0);
  });
});
