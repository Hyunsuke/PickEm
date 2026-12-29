// Comptes : profil, choix du rôle joueur / spectateur, gestion des rôles par l'admin.
//
// Le compte (e-mail + mot de passe haché) est créé par Firebase Authentication côté client.
// L'API complète ensuite le profil et pose le rôle (custom claim), vérifié à chaque requête.

import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../audit.js';
import { currentUser, requireAdmin, requireUser } from '../auth.js';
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
  await auth.getUser(uid).catch(() => {
    throw new HttpError(404, 'Compte introuvable');
  });
  await auth.setCustomUserClaims(uid, { role });
  await db.collection('users').doc(uid).set({ role, updatedAt: new Date() }, { merge: true });
  await audit('role_change', admin.uid, null, { uid, role });
  res.json({ uid, role });
});
