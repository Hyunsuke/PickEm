import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, as, store } from './helpers/api.js';

beforeEach(() => store.docs.clear());

const game = {
  name: 'Jeu de combat',
  stats: [
    { key: 'character', label: 'Personnage', type: 'choice', choices: ['Ryu', 'Ken'] },
    { key: 'kills', label: 'Kills', type: 'number' },
  ],
};

describe('jeux et statistiques', () => {
  it('réservé aux admins', async () => {
    expect((await request(app).post('/games').send(game)).status).toBe(401);
    expect((await request(app).post('/games').set(as('u1')).send(game)).status).toBe(403);
  });

  it('crée, modifie et supprime un jeu', async () => {
    const created = await request(app).post('/games').set(as('admin')).send(game);
    expect(created.status).toBe(201);
    const id = created.body.id;
    expect(store.docs.get(`games/${id}`)).toMatchObject({ name: 'Jeu de combat', kind: 'esport' });

    await request(app)
      .put(`/games/${id}`)
      .set(as('admin'))
      .send({ ...game, name: 'Babyfoot', kind: 'sport' });
    expect(store.docs.get(`games/${id}`)).toMatchObject({ name: 'Babyfoot', kind: 'sport' });

    expect((await request(app).delete(`/games/${id}`).set(as('admin'))).status).toBe(204);
    expect(store.docs.has(`games/${id}`)).toBe(false);
  });

  it('erreurs liées au champ concerné', async () => {
    const res = await request(app)
      .post('/games')
      .set(as('admin'))
      .send({ name: 'Jeu', stats: [{ key: 'Personnage!', label: 'Perso', type: 'choice' }] });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields)).toEqual(expect.arrayContaining(['stats.0.key']));
  });

  it('deux statistiques avec la même clé sont refusées', async () => {
    const res = await request(app)
      .post('/games')
      .set(as('admin'))
      .send({ name: 'Jeu', stats: [game.stats[1], game.stats[1]] });
    expect(res.body.fields.stats).toBe('Deux statistiques ont la même clé');
  });

  it('un jeu utilisé par un tournoi ne peut pas être supprimé', async () => {
    const id = (await request(app).post('/games').set(as('admin')).send(game)).body.id;
    await store.db.collection('tournaments').doc('t1').set({ gameId: id });
    expect((await request(app).delete(`/games/${id}`).set(as('admin'))).status).toBe(409);
  });
});
