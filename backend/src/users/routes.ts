// Comptes : profil, choix du rôle joueur / spectateur, gestion des rôles par l'admin.
//
// Le compte (e-mail + mot de passe haché) est créé par Firebase Authentication côté client.
// L'API complète ensuite le profil et pose le rôle (custom claim), vérifié à chaque requête.

import { Router } from 'express';
import type { UserRecord } from 'firebase-admin/auth';
import { z } from 'zod';
import { audit } from '../audit.js';
import { currentUser, markSuspended, requireAdmin, requireUser } from '../auth.js';
import { HttpError } from '../errors.js';
import { auth, db } from '../firebase.js';
import { renameInGroups } from '../groups/routes.js';
import { parse } from '../validation.js';

export const usersRouter = Router();

const displayName = z
  .string()
  .trim()
  .min(2, 'Le pseudo doit faire au moins 2 caractères')
  .max(40, 'Le pseudo doit faire au plus 40 caractères');

const profileSchema = z.object({
  displayName,
  role: z.enum(['player', 'spectator'], {
    error: 'Choisissez « joueur » ou « spectateur »',
  }),
});

// GET /me → profil de l'utilisateur connecté
usersRouter.get('/me', requireUser, async (_req, res) => {
  const user = currentUser(res);
  const snapshot = await db.collection('users').doc(user.uid).get();
  res.json({ uid: user.uid, role: user.role, ...(snapshot.data() ?? {}) });
});

// PUT /me { displayName, role } → termine l'inscription ou modifie le profil.
// Un admin garde son rôle (on ne peut pas se donner le rôle admin soi-même).
usersRouter.put('/me', requireUser, async (req, res) => {
  const user = currentUser(res);
  const body = parse(profileSchema, req.body);
  const role = user.role === 'admin' ? 'admin' : body.role;

  await auth.setCustomUserClaims(user.uid, { role });
  const ref = db.collection('users').doc(user.uid);
  const previousName = (await ref.get()).data()?.displayName;
  await ref.set({ displayName: body.displayName, role, updatedAt: new Date() }, { merge: true });
  if (previousName !== body.displayName) await renameInGroups(user.uid, body.displayName);
  // Le client doit rafraîchir son jeton (getIdToken(true)) pour que le rôle soit pris en compte.
  res.json({ uid: user.uid, displayName: body.displayName, role });
});

// PUT /users/:uid/role { role } → l'admin change le rôle d'un compte (modération).
usersRouter.put<{ uid: string }>('/users/:uid/role', requireAdmin, async (req, res) => {
  const admin = currentUser(res);
  const { role } = parse(
    z.object({ role: z.enum(['admin', 'player', 'spectator'], { error: 'Rôle inconnu' }) }),
    req.body,
  );
  const { uid } = req.params;
  if (uid === admin.uid && role !== 'admin') {
    throw new HttpError(400, 'Vous ne pouvez pas retirer votre propre rôle administrateur');
  }
  await moderated(uid);
  await auth.setCustomUserClaims(uid, { role });
  await db.collection('users').doc(uid).set({ role, updatedAt: new Date() }, { merge: true });
  await audit('role_change', admin.uid, null, { uid, role });
  res.json({ uid, role });
});

/** Un compte, tel que la page de modération l'affiche. */
async function account(record: UserRecord) {
  const profile = (await db.collection('users').doc(record.uid).get()).data();
  return {
    uid: record.uid,
    name: (profile?.displayName as string | undefined) ?? record.displayName ?? null,
    email: record.email ?? null,
    role: (record.customClaims?.role as string | undefined) ?? 'spectator',
    suspended: record.disabled,
    createdAt: record.metadata.creationTime,
    lastSignInAt: record.metadata.lastSignInTime ?? null,
  };
}

const PAGE_SIZE = 25;

// GET /users?q=&page= → comptes (admin) : tous, page par page, ou recherche par pseudo ou e-mail.
// La recherche regarde les pseudos (début exact) et, parmi les 1 000 premiers comptes, l'e-mail et
// le nom d'origine : lire les comptes chez Firebase Authentication ne coûte aucun quota Firestore.
usersRouter.get('/users', requireAdmin, async (req, res) => {
  const text = String(req.query.q ?? '').trim();
  if (!text) {
    const list = await auth.listUsers(PAGE_SIZE, String(req.query.page ?? '') || undefined);
    res.json({
      users: await Promise.all(list.users.map(account)),
      nextPage: list.pageToken ?? null,
    });
    return;
  }
  const profiles = await db
    .collection('users')
    .where('displayName', '>=', text)
    .where('displayName', '<=', `${text}\uf8ff`)
    .limit(PAGE_SIZE)
    .get();
  const byName = new Set(profiles.docs.map((doc) => doc.id));
  const wanted = text.toLowerCase();
  const { users } = await auth.listUsers(1000);
  const found = users.filter(
    (u) =>
      byName.delete(u.uid) ||
      [u.email, u.displayName].some((value) => value?.toLowerCase().includes(wanted)),
  );
  // Pseudos trouvés dont le compte est au-delà des 1 000 premiers.
  const others = await Promise.all([...byName].map((uid) => auth.getUser(uid).catch(() => null)));
  const all = [...others.filter((u) => u !== null), ...found].slice(0, PAGE_SIZE);
  res.json({ users: await Promise.all(all.map(account)), nextPage: null });
});

/** Compte visé par une action de modération ; 404 s'il n'existe pas. */
async function moderated(uid: string) {
  return auth.getUser(uid).catch(() => {
    throw new HttpError(404, 'Compte introuvable');
  });
}

const reason = z.string().trim().min(3, 'Indiquez la raison (3 caractères au moins)').max(500);

// PUT /users/:uid/name { displayName, reason } → l'admin remplace un pseudo inapproprié.
usersRouter.put<{ uid: string }>('/users/:uid/name', requireAdmin, async (req, res) => {
  const admin = currentUser(res);
  const body = parse(z.object({ displayName, reason }), req.body);
  const { uid } = req.params;
  await moderated(uid);
  const ref = db.collection('users').doc(uid);
  const before = (await ref.get()).data()?.displayName ?? null;
  await ref.set({ displayName: body.displayName, updatedAt: new Date() }, { merge: true });
  await renameInGroups(uid, body.displayName);
  await audit('account_renamed', admin.uid, null, {
    uid,
    before,
    after: body.displayName,
    reason: body.reason,
  });
  res.json({ uid, displayName: body.displayName });
});

// PUT /users/:uid/suspension { suspended, reason } → suspend un compte ou le rétablit.
usersRouter.put<{ uid: string }>('/users/:uid/suspension', requireAdmin, async (req, res) => {
  const admin = currentUser(res);
  const body = parse(z.object({ suspended: z.boolean(), reason }), req.body);
  const { uid } = req.params;
  if (uid === admin.uid)
    throw new HttpError(400, 'Vous ne pouvez pas suspendre votre propre compte');
  await moderated(uid);
  await auth.updateUser(uid, { disabled: body.suspended });
  if (body.suspended) await auth.revokeRefreshTokens(uid);
  markSuspended(uid, body.suspended);
  await db
    .collection('users')
    .doc(uid)
    .set({ suspended: body.suspended, updatedAt: new Date() }, { merge: true });
  await audit(body.suspended ? 'account_suspended' : 'account_restored', admin.uid, null, {
    uid,
    reason: body.reason,
  });
  res.json({ uid, suspended: body.suspended });
});
