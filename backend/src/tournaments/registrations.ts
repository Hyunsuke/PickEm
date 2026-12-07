// Inscriptions (solo ou équipe), liste d'attente, validation par l'admin.

import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../audit.js';
import { currentUser, requireAdmin, requireUser, type CurrentUser } from '../auth.js';
import { HttpError } from '../errors.js';
import { db } from '../firebase.js';
import { notify } from '../notifications.js';
import { parse, toDate } from '../validation.js';
import { validateFields, type ParticipantDoc } from './model.js';
import { assertInternal, loadTournament, tournamentRef, type Stored } from './store.js';

export const registrationsRouter = Router({ mergeParams: true });

type Params = { tournamentId: string };

const OCCUPYING = ['registered', 'checked_in'];

const byRegistration = (a: ParticipantDoc, b: ParticipantDoc) =>
  +toDate(a.registeredAt)! - +toDate(b.registeredAt)!;

async function displayName(user: CurrentUser) {
  const profile = await db.collection('users').doc(user.uid).get();
  return String(profile.data()?.displayName ?? user.email ?? 'Joueur');
}

/** Promeut les premiers de la liste d'attente tant qu'il reste des places. */
async function fillFromWaitlist(
  tournamentId: string,
  statusWhenPromoted: 'registered' | 'checked_in',
) {
  const tournament = await loadTournament(tournamentId);
  const max = tournament.data.registration.maxParticipants;
  const taken = tournament.participants.filter((p) => OCCUPYING.includes(p.status)).length;
  const candidates = tournament.participants
    .filter((p) => p.status === 'waitlist')
    // Au moment du check-in, seuls ceux qui ont fait leur check-in peuvent remplacer un absent.
    .filter((p) => statusWhenPromoted === 'registered' || p.checkedInAt)
    .sort(byRegistration)
    .slice(0, Math.max(0, max - taken));
  if (candidates.length === 0) return;
  const batch = db.batch();
  for (const p of candidates) {
    batch.set(
      tournamentRef(tournamentId).collection('participants').doc(p.id),
      { status: statusWhenPromoted },
      { merge: true },
    );
  }
  await batch.commit();
  await notify(
    candidates.flatMap((p) => p.memberIds),
    {
      type: 'registration_update',
      message: `Une place s’est libérée dans « ${String(tournament.data.name)} » : vous êtes inscrit`,
      tournamentId,
    },
  );
}

/**
 * Clôt le check-in : les inscrits sans check-in deviennent absents et sont remplacés par
 * les premiers de la liste d'attente qui ont fait leur check-in. Appelé au lancement.
 */
function mine(participants: Stored<ParticipantDoc>[], uid: string) {
  return participants.find(
    (p) => p.memberIds?.includes(uid) && !['withdrawn', 'rejected'].includes(p.status),
  );
}

async function openTournament(tournamentId: string) {
  const tournament = await loadTournament(tournamentId);
  assertInternal(tournament);
  if (tournament.data.isTemplate) throw new HttpError(409, 'Ce tournoi est un modèle');
  if (tournament.data.status !== 'upcoming' || tournament.matches.length > 0) {
    throw new HttpError(409, 'Le tournoi a commencé : les inscriptions sont fermées');
  }
  return tournament;
}

const registrationSchema = z.object({
  teamName: z.string().trim().min(2, 'Nom d’équipe : au moins 2 caractères').max(40).optional(),
  fields: z.record(z.string(), z.unknown()).default({}),
  inviteCode: z.string().optional(),
});

// POST /tournaments/:id/registrations { teamName?, fields, inviteCode? }
registrationsRouter.post<Params>('/registrations', requireUser, async (req, res) => {
  const user = currentUser(res);
  if (user.role === 'spectator') {
    throw new HttpError(403, 'Passez votre profil en « joueur » pour vous inscrire à un tournoi');
  }
  const body = parse(registrationSchema, req.body);
  const { tournamentId } = req.params;
  const tournament = await openTournament(tournamentId);
  const data = tournament.data;

  const closesAt = toDate(data.registration.closesAt);
  if (closesAt && closesAt < new Date()) throw new HttpError(409, 'Les inscriptions sont closes');
  if (data.visibility === 'invite') {
    const secret = await db.collection('tournamentSecrets').doc(tournamentId).get();
    if (body.inviteCode !== secret.data()?.inviteCode) {
      throw new HttpError(403, 'Tournoi sur invitation : code d’invitation manquant ou incorrect', {
        inviteCode: 'Code incorrect, demandez le lien d’invitation à l’organisateur',
      });
    }
  }
  if (mine(tournament.participants, user.uid)) throw new HttpError(409, 'Vous êtes déjà inscrit');

  const isTeam = data.participantType === 'team';
  if (isTeam && !body.teamName) {
    throw new HttpError(400, 'Indiquez le nom de votre équipe', {
      teamName: 'Nom d’équipe obligatoire',
    });
  }
  const { clean, errors } = validateFields(data.customFields ?? [], body.fields);
  if (Object.keys(errors).length > 0) {
    throw new HttpError(400, Object.values(errors)[0]!, errors);
  }

  const name = await displayName(user);
  const ref = tournamentRef(tournamentId).collection('participants').doc();
  const registration = data.registration;
  const inviteToken = isTeam ? randomBytes(12).toString('base64url') : null;

  // Transaction : deux inscriptions simultanées ne peuvent pas prendre la même dernière place.
  const status = await db.runTransaction(async (tx) => {
    const current = await tx.get(tournamentRef(tournamentId).collection('participants'));
    const taken = current.docs.filter((d) => OCCUPYING.includes(String(d.data()!.status))).length;
    const status =
      registration.mode === 'approval'
        ? 'pending'
        : taken < registration.maxParticipants
          ? 'registered'
          : 'waitlist';
    const doc: ParticipantDoc = {
      name: isTeam ? body.teamName! : name,
      seed: null,
      placement: null,
      status,
      memberIds: [user.uid],
      captainId: isTeam ? user.uid : null,
      members: [{ userId: user.uid, name, role: 'starter' }],
      fields: clean,
      registeredAt: new Date(),
      checkedInAt: null,
    };
    tx.set(ref, doc as never);
    if (inviteToken) {
      tx.set(db.collection('teamInvites').doc(inviteToken), {
        tournamentId,
        participantId: ref.id,
      });
    }
    return status;
  });
  res.status(201).json({ participantId: ref.id, status, inviteToken });
});

// GET /tournaments/:id/registrations/me → mon inscription (+ lien d'invitation si capitaine)
registrationsRouter.get<Params>('/registrations/me', requireUser, async (req, res) => {
  const user = currentUser(res);
  const tournament = await loadTournament(req.params.tournamentId);
  const participant = mine(tournament.participants, user.uid);
  if (!participant) throw new HttpError(404, 'Vous n’êtes pas inscrit à ce tournoi');
  let inviteToken: string | null = null;
  if (participant.captainId === user.uid) {
    const invite = await db
      .collection('teamInvites')
      .where('participantId', '==', participant.id)
      .limit(1)
      .get();
    inviteToken = invite.docs[0]?.id ?? null;
  }
  res.json({ ...participant, inviteToken });
});

// DELETE /tournaments/:id/registrations/me → se désinscrire (capitaine : toute l'équipe)
registrationsRouter.delete<Params>('/registrations/me', requireUser, async (req, res) => {
  const user = currentUser(res);
  const tournament = await openTournament(req.params.tournamentId);
  const participant = mine(tournament.participants, user.uid);
  if (!participant) throw new HttpError(404, 'Vous n’êtes pas inscrit à ce tournoi');
  const ref = tournamentRef(tournament.id).collection('participants').doc(participant.id);

  if (participant.captainId && participant.captainId !== user.uid) {
    // Un membre quitte l'équipe.
    await ref.set(
      {
        members: participant.members.filter((m) => m.userId !== user.uid),
        memberIds: participant.memberIds.filter((id) => id !== user.uid),
      },
      { merge: true },
    );
  } else {
    await ref.set({ status: 'withdrawn' }, { merge: true });
    if (OCCUPYING.includes(participant.status)) await fillFromWaitlist(tournament.id, 'registered');
  }
  res.status(204).end();
});

// --- Admin ---------------------------------------------------------------

// POST /tournaments/:id/participants/:pid/decision { decision: 'approve' | 'reject' }
registrationsRouter.post<Params & { participantId: string }>(
  '/participants/:participantId/decision',
  requireAdmin,
  async (req, res) => {
    const { decision } = parse(z.object({ decision: z.enum(['approve', 'reject']) }), req.body);
    const tournament = await openTournament(req.params.tournamentId);
    const participant = tournament.participants.find((p) => p.id === req.params.participantId);
    if (!participant || participant.status !== 'pending') {
      throw new HttpError(404, 'Aucune inscription en attente pour ce participant');
    }
    const max = tournament.data.registration.maxParticipants;
    const taken = tournament.participants.filter((p) => OCCUPYING.includes(p.status)).length;
    const status = decision === 'reject' ? 'rejected' : taken < max ? 'registered' : 'waitlist';
    await tournamentRef(tournament.id)
      .collection('participants')
      .doc(participant.id)
      .set({ status }, { merge: true });
    const label = {
      rejected: 'refusée',
      registered: 'acceptée',
      waitlist: 'acceptée en liste d’attente',
    }[status];
    await notify(participant.memberIds, {
      type: 'registration_update',
      message: `Votre inscription à « ${String(tournament.data.name)} » est ${label}`,
      tournamentId: tournament.id,
    });
    res.json({ status });
  },
);

// PUT /tournaments/:id/participants/:pid { name?, seed? } → l'admin corrige un nom ou fixe un seed
registrationsRouter.put<Params & { participantId: string }>(
  '/participants/:participantId',
  requireAdmin,
  async (req, res) => {
    const body = parse(
      z.object({
        name: z.string().trim().min(1).max(40).optional(),
        seed: z.number().int().min(1).nullable().optional(),
      }),
      req.body,
    );
    const tournament = await loadTournament(req.params.tournamentId);
    assertInternal(tournament);
    if (!tournament.participants.some((p) => p.id === req.params.participantId)) {
      throw new HttpError(404, 'Participant introuvable');
    }
    if (body.seed !== undefined && tournament.matches.length > 0) {
      throw new HttpError(409, 'Tournoi lancé : les seeds ne peuvent plus changer');
    }
    await tournamentRef(tournament.id)
      .collection('participants')
      .doc(req.params.participantId)
      .set(body, { merge: true });
    res.json({ ok: true });
  },
);

// POST /tournaments/:id/participants/:pid/disqualify { reason } → modération : retirer un participant
registrationsRouter.post<Params & { participantId: string }>(
  '/participants/:participantId/disqualify',
  requireAdmin,
  async (req, res) => {
    const admin = currentUser(res);
    const { reason } = parse(
      z.object({ reason: z.string().trim().min(3, 'Indiquez la raison').max(500) }),
      req.body,
    );
    const tournament = await loadTournament(req.params.tournamentId);
    assertInternal(tournament);
    const participant = tournament.participants.find((p) => p.id === req.params.participantId);
    if (!participant) throw new HttpError(404, 'Participant introuvable');

    const ref = tournamentRef(tournament.id).collection('participants').doc(participant.id);
    if (tournament.matches.length > 0) {
      throw new HttpError(409, 'Tournoi lancé : un participant ne peut plus être retiré');
    }
    // Retiré du tournoi : sa place revient à la liste d'attente.
    await ref.set({ status: 'rejected' }, { merge: true });
    await audit('participant_removed', admin.uid, tournament.id, {
      participantId: participant.id,
      reason,
    });
    await fillFromWaitlist(tournament.id, 'registered');
    res.json({ ok: true });
  },
);
