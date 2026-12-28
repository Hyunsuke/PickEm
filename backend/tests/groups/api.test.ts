import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, as, store } from '../helpers/api.js';
import { matchAt, participantId, startedTournament } from '../tournaments/apiHelpers.js';

beforeEach(() => store.docs.clear());

const post = (path: string, user: string, body: object = {}) =>
  request(app).post(path).set(as(user)).send(body);
const get = (path: string, user: string) => request(app).get(path).set(as(user));
const remove = (path: string, user: string) => request(app).delete(path).set(as(user));
const group = (id: string) => store.docs.get(`groups/${id}`) as Record<string, any>;
const codeOf = async (id: string, user: string) =>
  (await get(`/groups/${id}/invite`, user)).body.code as string;

/** Groupe d'ana (propriétaire) et bob. */
async function createGroup() {
  const id = (await post('/groups', 'ana', { name: 'Les Lynx' })).body.id as string;
  await post('/groups/join', 'bob', { code: await codeOf(id, 'ana') });
  return id;
}

describe('groupes privés', () => {
  it('créer, rejoindre par lien (une seule fois), pseudos sans e-mail', async () => {
    expect((await request(app).post('/groups').send({ name: 'X' })).status).toBe(401);
    expect((await post('/groups', 'ana', { name: ' a ' })).body.fields.name).toBeDefined();
    const id = await createGroup();
    await post('/groups/join', 'bob', { code: await codeOf(id, 'bob') });
    expect(group(id)).toMatchObject({ ownerId: 'ana', memberIds: ['ana', 'bob'] });
    expect(JSON.stringify(group(id))).not.toContain('@');
    expect((await post('/groups/join', 'eve', { code: 'inconnu' })).status).toBe(404);
    expect((await post('/groups/join', 'eve', { code: 'a/b' })).status).toBe(404);
  });

  it('invisible pour qui n’est pas membre', async () => {
    const id = await createGroup();
    expect((await get(`/groups/${id}/invite`, 'eve')).status).toBe(404);
    expect((await get(`/groups/${id}/predictions/t`, 'eve')).status).toBe(404);
    expect((await remove(`/groups/${id}/members/bob`, 'eve')).status).toBe(404);
  });

  it('seul le propriétaire retire un membre, et l’ancien lien ne marche plus', async () => {
    const id = await createGroup();
    const oldCode = await codeOf(id, 'ana');
    expect((await remove(`/groups/${id}/members/ana`, 'bob')).status).toBe(403);
    expect((await remove(`/groups/${id}/members/bob`, 'ana')).status).toBe(204);
    expect(group(id).memberIds).toEqual(['ana']);
    expect((await post('/groups/join', 'bob', { code: oldCode })).status).toBe(404);
    expect(await codeOf(id, 'ana')).not.toBe(oldCode);
  });

  it('le propriétaire part : relais, puis suppression avec le dernier membre', async () => {
    const id = await createGroup();
    await remove(`/groups/${id}/members/ana`, 'ana');
    expect(group(id)).toMatchObject({ ownerId: 'bob', memberIds: ['bob'] });
    await remove(`/groups/${id}/members/bob`, 'bob');
    expect(group(id)).toBeUndefined();
    expect([...store.docs.keys()].some((key) => key.startsWith('groupInvites/'))).toBe(false);
  });

  it('un nouveau pseudo se voit dans le groupe', async () => {
    const id = await createGroup();
    await request(app).put('/me').set(as('bob')).send({ displayName: 'Bobby', role: 'spectator' });
    expect(group(id).members).toContainEqual({ userId: 'bob', name: 'Bobby' });
  });
});

describe('pronostics des amis', () => {
  it('cachés avant le verrouillage, visibles après, et jamais ceux d’un inconnu', async () => {
    const id = await createGroup();
    const tournament = await startedTournament();
    const [semi1, semi2] = [matchAt(tournament, 1, 0), matchAt(tournament, 1, 1)];
    const predict = (user: string, matchId: string, name: string) =>
      request(app)
        .put(`/tournaments/${tournament}/predictions/${matchId}`)
        .set(as(user))
        .send({ winnerId: participantId(tournament, name) });
    await predict('bob', semi1.id, 'U1');
    await predict('bob', semi2.id, 'U2');
    await predict('eve', semi1.id, 'U1');

    const seen = async () =>
      (await get(`/groups/${id}/predictions/${tournament}`, 'ana')).body.predictions;
    expect(await seen()).toEqual([]);

    await request(app).post(`/tournaments/${tournament}/matches/${semi1.id}/call`).set(as('admin'));
    expect(await seen()).toEqual([
      expect.objectContaining({
        userId: 'bob',
        matchId: semi1.id,
        winnerId: participantId(tournament, 'U1'),
      }),
    ]);
  });
});
