// Groupes privés entre amis : créer, rejoindre par lien, quitter, retirer un membre, et voir
// les pronostics des membres une fois verrouillés.
//
// Stockage :
// - groups/{id} : nom, propriétaire et membres (lisible par ses membres, voir firestore.rules) ;
// - groupInvites/{code} : code du lien d'invitation → groupe (jamais lu par les clients).
// Le classement d'un groupe n'est pas stocké : le web le tire des totaux du tournoi, de la
// saison ou du général (frontend/src/lib/groups.ts), donc il est toujours en temps réel.

import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { currentUser, requireUser } from '../auth.js';
import { HttpError } from '../errors.js';
import { db } from '../firebase.js';
import { isMatchLocked, isPhaseLocked } from '../predictions/lock.js';
import { toMatchResult } from '../predictions/store.js';
import { loadTournament } from '../tournaments/store.js';
import { publicName } from '../users/publicName.js';
import { parse } from '../validation.js';

export const groupsRouter = Router();

const MAX_MEMBERS = 50;
const MAX_GROUPS = 20;

export interface GroupDoc {
  name: string;
  ownerId: string;
  memberIds: string[];
  members: { userId: string; name: string }[];
  createdAt: Date;
}

const groups = () => db.collection('groups');
const invites = () => db.collection('groupInvites');
const newCode = () => randomBytes(12).toString('base64url');

/** Le groupe, seulement pour un de ses membres (404 sinon : on ne révèle pas qu'il existe). */
async function memberGroup(groupId: string, uid: string): Promise<GroupDoc> {
  const group = (await groups().doc(groupId).get()).data() as GroupDoc | undefined;
  if (!group?.memberIds.includes(uid)) throw new HttpError(404, 'Groupe introuvable');
  return group;
}

const groupsOf = (uid: string) => groups().where('memberIds', 'array-contains', uid).get();

async function assertCanAddGroup(uid: string) {
  if ((await groupsOf(uid)).docs.length >= MAX_GROUPS) {
    throw new HttpError(409, `Vous êtes déjà dans ${MAX_GROUPS} groupes : quittez-en un d’abord`);
  }
}

// POST /groups { name } → crée un groupe dont on est propriétaire
groupsRouter.post('/', requireUser, async (req, res) => {
  const { uid } = currentUser(res);
  const { name } = parse(
    z.object({
      name: z
        .string()
        .trim()
        .min(2, 'Le nom doit faire au moins 2 caractères')
        .max(40, 'Le nom doit faire au plus 40 caractères'),
    }),
    req.body,
  );
  await assertCanAddGroup(uid);
  const group: GroupDoc = {
    name,
    ownerId: uid,
    memberIds: [uid],
    members: [{ userId: uid, name: await publicName(uid) }],
    createdAt: new Date(),
  };
  const ref = groups().doc();
  const batch = db.batch();
  batch.set(ref, group);
  batch.set(invites().doc(newCode()), { groupId: ref.id });
  await batch.commit();
  res.status(201).json({ id: ref.id });
});

// POST /groups/join { code } → rejoindre avec le lien reçu
groupsRouter.post('/join', requireUser, async (req, res) => {
  const { uid } = currentUser(res);
  const { code } = parse(z.object({ code: z.string().min(1, 'Lien incomplet') }), req.body);
  // Un code contenant « / » désignerait un autre chemin Firestore.
  const invite = /^[\w-]+$/.test(code) ? (await invites().doc(code).get()).data() : undefined;
  if (!invite) {
    throw new HttpError(404, 'Lien d’invitation invalide ou expiré : demandez-en un nouveau');
  }
  await assertCanAddGroup(uid);
  const name = await publicName(uid);
  const ref = groups().doc(String(invite.groupId));
  // Transaction : deux personnes qui rejoignent en même temps ne s'effacent pas l'une l'autre.
  await db.runTransaction(async (tx) => {
    const group = (await tx.get(ref)).data() as GroupDoc | undefined;
    if (!group) throw new HttpError(404, 'Ce groupe n’existe plus');
    if (group.memberIds.includes(uid)) return;
    if (group.memberIds.length >= MAX_MEMBERS) {
      throw new HttpError(409, `Ce groupe est complet (${MAX_MEMBERS} membres)`);
    }
    tx.set(
      ref,
      {
        memberIds: [...group.memberIds, uid],
        members: [...group.members, { userId: uid, name }],
      },
      { merge: true },
    );
  });
  res.json({ id: ref.id });
});

// GET /groups/:groupId/invite → code du lien d'invitation (membres)
groupsRouter.get<{ groupId: string }>('/:groupId/invite', requireUser, async (req, res) => {
  const { groupId } = req.params;
  await memberGroup(groupId, currentUser(res).uid);
  const invite = await invites().where('groupId', '==', groupId).limit(1).get();
  res.json({ code: invite.docs[0]?.id ?? null });
});

// DELETE /groups/:groupId/members/:userId → quitter le groupe, ou retirer un membre (propriétaire)
groupsRouter.delete<{ groupId: string; userId: string }>(
  '/:groupId/members/:userId',
  requireUser,
  async (req, res) => {
    const { uid } = currentUser(res);
    const { groupId, userId } = req.params;
    await memberGroup(groupId, uid);
    const codes = await invites().where('groupId', '==', groupId).get();
    const ref = groups().doc(groupId);
    await db.runTransaction(async (tx) => {
      const group = (await tx.get(ref)).data() as GroupDoc | undefined;
      if (!group) throw new HttpError(404, 'Groupe introuvable');
      if (userId !== uid && group.ownerId !== uid) {
        throw new HttpError(403, 'Seul le propriétaire du groupe peut retirer un membre');
      }
      if (!group.memberIds.includes(userId)) throw new HttpError(404, 'Membre introuvable');
      const memberIds = group.memberIds.filter((id) => id !== userId);
      if (memberIds.length === 0) {
        // Dernier membre parti : le groupe disparaît.
        tx.delete(ref);
        for (const code of codes.docs) tx.delete(code.ref);
        return;
      }
      tx.set(
        ref,
        {
          memberIds,
          members: group.members.filter((m) => m.userId !== userId),
          // Le propriétaire part : le plus ancien membre prend le relais.
          ownerId: group.ownerId === userId ? memberIds[0]! : group.ownerId,
        },
        { merge: true },
      );
      if (userId !== uid) {
        // Membre retiré : le lien change, sinon il pourrait revenir avec l'ancien.
        for (const code of codes.docs) tx.delete(code.ref);
        tx.set(invites().doc(newCode()), { groupId });
      }
    });
    res.status(204).end();
  },
);

// GET /groups/:groupId/predictions/:tournamentId → pronostics verrouillés des membres.
// Ils passent par l'API et non par Firestore : c'est le serveur qui décide, sur son horloge, de ce
// qui est verrouillé. Rien n'est renvoyé, pas même un nombre, tant qu'un match est ouvert.
groupsRouter.get<{ groupId: string; tournamentId: string }>(
  '/:groupId/predictions/:tournamentId',
  requireUser,
  async (req, res) => {
    const group = await memberGroup(req.params.groupId, currentUser(res).uid);
    const { matches } = await loadTournament(req.params.tournamentId);
    const now = new Date();
    const played = matches.filter((m) => !m.bye).map((m) => toMatchResult(m as never));
    const lockedMatches = new Set(played.filter((m) => isMatchLocked(m, now)).map((m) => m.id));
    const lockedPhases = new Set(
      [...new Set(played.map((m) => m.phaseId))].filter((phaseId) =>
        isPhaseLocked(
          played.filter((m) => m.phaseId === phaseId),
          now,
        ),
      ),
    );

    // Firestore limite `in` à 30 valeurs.
    const chunks = [group.memberIds.slice(0, 30), group.memberIds.slice(30)].filter(
      (ids) => ids.length > 0,
    );
    const snapshots = await Promise.all(
      chunks.map((ids) =>
        db
          .collection('predictions')
          .where('tournamentId', '==', req.params.tournamentId)
          .where('userId', 'in', ids)
          .get(),
      ),
    );
    const all = snapshots.flatMap((s) => s.docs.map((doc) => doc.data()));
    res.json({
      predictions: all
        .filter((p) => p.kind === 'match' && lockedMatches.has(p.matchId))
        .map(({ userId, matchId, winnerId, score, outcome, points, exact }) => ({
          userId,
          matchId,
          winnerId,
          score,
          outcome,
          points,
          exact,
        })),
      brackets: all
        .filter((p) => p.kind === 'bracket' && lockedPhases.has(p.phaseId))
        .map(({ userId, phaseId, picks }) => ({ userId, phaseId, picks })),
    });
  },
);

/** Après un changement de pseudo : met à jour le nom affiché dans ses groupes. */
export async function renameInGroups(uid: string, name: string) {
  for (const { ref } of (await groupsOf(uid)).docs) {
    await db.runTransaction(async (tx) => {
      const group = (await tx.get(ref)).data() as GroupDoc | undefined;
      if (!group) return;
      const members = group.members.map((m) => (m.userId === uid ? { ...m, name } : m));
      tx.set(ref, { members }, { merge: true });
    });
  }
}
