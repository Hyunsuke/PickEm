// Mise en place commune des tests d'API : Firebase simulé (base en mémoire, comptes de test).
// À importer en premier dans un fichier de test : `import { app, as, store } from './helpers/api.js'`.
import { vi } from 'vitest';
import type { createFakeFirestore } from './fakeFirestore.js';

const fake = vi.hoisted(() => ({
  store: undefined as ReturnType<typeof createFakeFirestore> | undefined,
}));

/** Jeton → compte. « admin » est administrateur, « spectateur » spectateur, le reste joueurs. */
export const verifyIdToken = vi.fn(async (token: string) => {
  if (token === 'invalide') throw new Error('jeton invalide');
  const role = token === 'admin' ? 'admin' : token === 'spectateur' ? 'spectator' : 'player';
  return { uid: token, role, email: `${token}@exemple.test` };
});
export const setCustomUserClaims = vi.fn(async () => {});
export const updateUser = vi.fn(async (_uid: string, _change: object) => {});
export const revokeRefreshTokens = vi.fn(async (_uid: string) => {});
export const listUsers = vi.fn(
  async (_max: number, _page?: string): Promise<{ users: object[]; pageToken?: string }> => ({
    users: [],
  }),
);
export const getUser = vi.fn(async (uid: string) => ({ uid }));

vi.mock('../../src/firebase.js', async () => {
  const { createFakeFirestore } = await import('./fakeFirestore.js');
  fake.store = createFakeFirestore();
  return {
    db: fake.store.db,
    auth: {
      verifyIdToken: (t: string) => verifyIdToken(t),
      setCustomUserClaims: (...args: unknown[]) => setCustomUserClaims(...(args as [])),
      getUser: (uid: string) => getUser(uid),
      listUsers: (max: number, page?: string) => listUsers(max, page),
      updateUser: (uid: string, change: object) => updateUser(uid, change),
      revokeRefreshTokens: (uid: string) => revokeRefreshTokens(uid),
    },
  };
});

export const { app } = await import('../../src/app.js');
export const store = fake.store!;

/** En-tête d'authentification pour ce jeton (« admin », « u1 »…). */
export const as = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Date ISO dans `n` heures (négatif = dans le passé). */
export const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();

/** Actions enregistrées dans le journal d'audit. */
export const auditActions = () =>
  [...store.docs.entries()].filter(([k]) => k.startsWith('auditLog/')).map(([, v]) => v.action);
