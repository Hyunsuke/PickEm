import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  app,
  as,
  auditActions,
  getUser,
  listUsers,
  revokeRefreshTokens,
  setCustomUserClaims,
  store,
  updateUser,
} from './helpers/api.js';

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

  it('liste et recherche des comptes, réservées à l’admin', async () => {
    const record = (uid: string, displayName?: string) => ({
      uid,
      displayName,
      email: `${uid}@exemple.test`,
      disabled: false,
      customClaims: uid === 'u1' ? { role: 'player' } : undefined,
      metadata: { creationTime: 'hier', lastSignInTime: null },
    });
    await store.db.collection('users').doc('u1').set({ displayName: 'Alice' });
    listUsers.mockResolvedValue({ users: [record('u1'), record('sim-1', 'RenardRapide1')] });
    const get = (path: string, token = 'admin') => request(app).get(path).set(as(token));

    expect((await get('/users', 'u1')).status).toBe(403);
    const list = await get('/users');
    expect(list.body.users).toEqual([
      expect.objectContaining({ uid: 'u1', name: 'Alice', role: 'player', suspended: false }),
      expect.objectContaining({ uid: 'sim-1', name: 'RenardRapide1', role: 'spectator' }),
    ]);
    const search = async (q: string) =>
      (await get(`/users?q=${q}`)).body.users.map((u: { uid: string }) => u.uid);
    expect(await search('Ali')).toEqual(['u1']);
    expect(await search('renard')).toEqual(['sim-1']);
    expect(await search('u1@exemple')).toEqual(['u1']);
    expect(await search('personne')).toEqual([]);
  });

  it('modération : l’admin remplace un pseudo, la raison est journalisée', async () => {
    await request(app).put('/me').set(as('u3')).send({ displayName: 'Vilain', role: 'player' });
    await request(app).post('/groups').set(as('u3')).send({ name: 'Les amis' });
    const rename = (token: string, body: object) =>
      request(app).put('/users/u3/name').set(as(token)).send(body);
    expect((await rename('u1', { displayName: 'Correct', reason: 'Insulte' })).status).toBe(403);
    expect((await rename('admin', { displayName: 'Correct' })).body.fields.reason).toBeDefined();
    expect((await rename('admin', { displayName: 'Correct', reason: 'Insulte' })).status).toBe(200);
    expect(store.docs.get('users/u3')).toMatchObject({ displayName: 'Correct' });
    const group = [...store.docs].find(([key]) => key.startsWith('groups/'))![1];
    expect(group.members).toEqual([{ userId: 'u3', name: 'Correct' }]);
    const entry = [...store.docs].find(([key]) => key.startsWith('auditLog/'))![1];
    expect(entry).toMatchObject({
      action: 'account_renamed',
      userId: 'admin',
      details: { uid: 'u3', before: 'Vilain', after: 'Correct', reason: 'Insulte' },
    });
  });

  it('modération : un compte suspendu est refusé tout de suite, puis rétabli', async () => {
    const suspend = (suspended: boolean, uid = 'u4') =>
      request(app)
        .put(`/users/${uid}/suspension`)
        .set(as('admin'))
        .send({ suspended, reason: 'Triche répétée' });
    expect((await request(app).get('/me').set(as('u4'))).status).toBe(200);
    expect((await suspend(true)).status).toBe(200);
    expect(updateUser).toHaveBeenCalledWith('u4', { disabled: true });
    expect(revokeRefreshTokens).toHaveBeenCalledWith('u4');
    // Son jeton est encore valable pour Firebase, mais l'API le refuse déjà.
    const refused = await request(app).get('/me').set(as('u4'));
    expect(refused.status).toBe(403);
    expect(refused.body.error).toMatch(/suspendu/);
    await suspend(false);
    expect((await request(app).get('/me').set(as('u4'))).status).toBe(200);
    expect(auditActions()).toEqual(['account_suspended', 'account_restored']);
    expect((await suspend(true, 'admin')).status).toBe(400);
    getUser.mockRejectedValueOnce(new Error('introuvable'));
    expect((await suspend(true, 'inconnu')).status).toBe(404);
  });

  it('sans jeton ou avec un jeton invalide : 401', async () => {
    expect((await request(app).get('/me')).status).toBe(401);
    expect((await request(app).get('/me').set(as('invalide'))).status).toBe(401);
  });
});
