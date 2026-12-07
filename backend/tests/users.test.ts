import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, as, auditActions, setCustomUserClaims, store } from './helpers/api.js';

beforeEach(() => store.docs.clear());

describe('comptes et rôles', () => {
  it('PUT /me termine l’inscription avec le rôle choisi', async () => {
    const res = await request(app)
      .put('/me')
      .set(as('u1'))
      .send({ displayName: 'Alice', role: 'player' });
    expect(res.status).toBe(200);
    expect(setCustomUserClaims).toHaveBeenCalledWith('u1', { role: 'player' });
    expect(store.docs.get('users/u1')).toMatchObject({ displayName: 'Alice', role: 'player' });
  });

  it('GET /me renvoie le profil', async () => {
    await store.db.collection('users').doc('u1').set({ displayName: 'Alice' });
    const res = await request(app).get('/me').set(as('u1'));
    expect(res.body).toMatchObject({ uid: 'u1', role: 'player', displayName: 'Alice' });
  });

  it('on ne peut pas se donner le rôle admin soi-même', async () => {
    const res = await request(app)
      .put('/me')
      .set(as('u1'))
      .send({ displayName: 'Alice', role: 'admin' });
    expect(res.status).toBe(400);
    expect(res.body.fields.role).toBeDefined();
  });

  it('pseudo trop court : erreur liée au champ', async () => {
    const res = await request(app)
      .put('/me')
      .set(as('u1'))
      .send({ displayName: 'A', role: 'player' });
    expect(res.body.fields).toEqual({ displayName: 'Le pseudo doit faire au moins 2 caractères' });
  });

  it('un admin garde son rôle', async () => {
    await request(app).put('/me').set(as('admin')).send({ displayName: 'Orga', role: 'player' });
    expect(setCustomUserClaims).toHaveBeenLastCalledWith('admin', { role: 'admin' });
  });

  it('l’admin change le rôle d’un compte, c’est journalisé ; un joueur ne peut pas', async () => {
    expect(
      (await request(app).put('/users/u2/role').set(as('u1')).send({ role: 'admin' })).status,
    ).toBe(403);
    const res = await request(app).put('/users/u2/role').set(as('admin')).send({ role: 'admin' });
    expect(res.status).toBe(200);
    expect(auditActions()).toEqual(['role_change']);
  });

  it('sans jeton ou avec un jeton invalide : 401', async () => {
    expect((await request(app).get('/me')).status).toBe(401);
    expect((await request(app).get('/me').set(as('invalide'))).status).toBe(401);
  });
});
