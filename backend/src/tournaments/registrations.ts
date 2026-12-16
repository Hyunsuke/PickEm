// Inscriptions (solo ou équipe), liste d'attente, validation par l'admin, équipes et
// invitations par lien, check-in et remplacement des absents.

import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../audit.js';
import { currentUser, requireAdmin, requireUser, type CurrentUser } from '../auth.js';
import { HttpError } from '../errors.js';
import { db } from '../firebase.js';
import { notify } from '../notifications.js';
import { onResultsChanged } from '../results/onResultsChanged.js';
import { parse, toDate } from '../validation.js';
import { validateFields, type Member, type ParticipantDoc } from './model.js';
import { assertInternal, loadTournament, tournamentRef, type Stored } from './store.js';

export const registrationsRouter = Router({ mergeParams: true });

type Params = { tournamentId: string };

const OCCUPYING = ['registered', 'checked_in'];

const byRegistration = (a: ParticipantDoc, b: ParticipantDoc) =>
  +toDate(a.registeredAt)! - +toDate(b.registeredAt)!;

/**
 * Nom public du joueur : son pseudo. Jamais son e-mail (donnée personnelle, et les
 * participants sont lisibles par tous) : sans pseudo, « Joueur » suivi du début de son id.
 */
async function displayName(user: CurrentUser) {
  const profile = await db.collection('users').doc(user.uid).get();
  return String(profile.data()?.displayName ?? `Joueur ${user.uid.slice(0, 6)}`);
}

/** Un spectateur ne joue pas : il doit d'abord passer son profil en « joueur ». */
function assertCanPlay(user: CurrentUser) {
  if (user.role === 'spectator') {
    throw new HttpError(403, 'Passez votre profil en « joueur » pour vous inscrire à un tournoi');
  }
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
export async function closeCheckIn(tournamentId: string) {
  const tournament = await loadTournament(tournamentId);
  const absent = tournament.participants.filter((p) => p.status === 'registered');
  const batch = db.batch();
  for (const p of absent) {
    batch.set(
      tournamentRef(tournamentId).collection('participants').doc(p.id),
      { status: 'absent' },
      { merge: true },
    );
  }
  await batch.commit();
  await fillFromWaitlist(tournamentId, 'checked_in');
}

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
  assertCanPlay(user);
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

// POST /tournaments/:id/teams/join { token } → rejoindre une équipe avec le lien d'invitation
registrationsRouter.post<Params>('/teams/join', requireUser, async (req, res) => {
  const user = currentUser(res);
  assertCanPlay(user);
  const { token } = parse(
    z.object({ token: z.string().min(1, 'Lien d’invitation invalide') }),
    req.body,
  );
  const invite = (await db.collection('teamInvites').doc(token).get()).data();
  if (!invite || invite.tournamentId !== req.params.tournamentId) {
    throw new HttpError(
      404,
      'Lien d’invitation invalide ou expiré : demandez-en un nouveau au capitaine',
    );
  }
  const tournament = await openTournament(req.params.tournamentId);
  if (mine(tournament.participants, user.uid))
    throw new HttpError(409, 'Vous êtes déjà inscrit à ce tournoi');
  const team = tournament.participants.find((p) => p.id === invite.participantId);
  if (!team || ['withdrawn', 'rejected'].includes(team.status))
    throw new HttpError(404, 'Équipe introuvable');
  const size = tournament.data.teamSize!;
  if (team.members.length >= size.max)
    throw new HttpError(409, `L’équipe est complète (${size.max} membres)`);

  const starters = team.members.filter((m) => m.role === 'starter').length;
  const member: Member = {
    userId: user.uid,
    name: await displayName(user),
    role: starters < size.min ? 'starter' : 'sub',
  };
  await tournamentRef(tournament.id)
    .collection('participants')
    .doc(team.id)
    .set(
      { members: [...team.members, member], memberIds: [...team.memberIds, user.uid] },
      { merge: true },
    );
  res.json({ participantId: team.id, role: member.role });
});

/** Équipe dont l'utilisateur est capitaine (ou 403). */
function captainTeam(participants: Stored<ParticipantDoc>[], uid: string, participantId: string) {
  const team = participants.find((p) => p.id === participantId);
  if (!team) throw new HttpError(404, 'Équipe introuvable');
  if (team.captainId !== uid) throw new HttpError(403, 'Réservé au capitaine de l’équipe');
  return team;
}

// PUT /tournaments/:id/teams/:participantId/members/:userId { role } → titulaire / remplaçant
registrationsRouter.put<Params & { participantId: string; userId: string }>(
  '/teams/:participantId/members/:userId',
  requireUser,
  async (req, res) => {
    const user = currentUser(res);
    const { role } = parse(z.object({ role: z.enum(['starter', 'sub']) }), req.body);
    const tournament = await openTournament(req.params.tournamentId);
    const team = captainTeam(tournament.participants, user.uid, req.params.participantId);
    if (!team.memberIds.includes(req.params.userId)) throw new HttpError(404, 'Membre introuvable');
    const members = team.members.map((m) => (m.userId === req.params.userId ? { ...m, role } : m));
    await tournamentRef(tournament.id)
      .collection('participants')
      .doc(team.id)
      .set({ members }, { merge: true });
    res.json({ members });
  },
);

// DELETE /tournaments/:id/teams/:participantId/members/:userId → le capitaine retire un membre
registrationsRouter.delete<Params & { participantId: string; userId: string }>(
  '/teams/:participantId/members/:userId',
  requireUser,
  async (req, res) => {
    const user = currentUser(res);
    const tournament = await openTournament(req.params.tournamentId);
    const team = captainTeam(tournament.participants, user.uid, req.params.participantId);
    if (req.params.userId === user.uid) {
      throw new HttpError(400, 'Le capitaine ne peut pas se retirer : désinscrivez l’équipe');
    }
    await tournamentRef(tournament.id)
      .collection('participants')
      .doc(team.id)
      .set(
        {
          members: team.members.filter((m) => m.userId !== req.params.userId),
          memberIds: team.memberIds.filter((id) => id !== req.params.userId),
        },
        { merge: true },
      );
    res.status(204).end();
  },
);

// POST /tournaments/:id/check-in → check-in pendant la plage horaire
registrationsRouter.post<Params>('/check-in', requireUser, async (req, res) => {
  const user = currentUser(res);
  const tournament = await openTournament(req.params.tournamentId);
  const window = tournament.data.checkIn;
  if (!window) throw new HttpError(409, 'Ce tournoi n’a pas de check-in');
  const now = new Date();
  if (now < toDate(window.opensAt)! || now > toDate(window.closesAt)!) {
    throw new HttpError(409, 'Le check-in n’est pas ouvert en ce moment');
  }
  const participant = mine(tournament.participants, user.uid);
  if (!participant || !['registered', 'waitlist', 'checked_in'].includes(participant.status)) {
    throw new HttpError(404, 'Vous n’êtes pas inscrit (ou pas encore validé) à ce tournoi');
  }
  if (participant.captainId && participant.captainId !== user.uid) {
    throw new HttpError(403, 'C’est le capitaine qui fait le check-in de l’équipe');
  }
  const size = tournament.data.teamSize;
  const starters = participant.members.filter((m) => m.role === 'starter').length;
  if (size && starters < size.min) {
    throw new HttpError(
      409,
      `Il faut au moins ${size.min} titulaires pour faire le check-in (vous en avez ${starters})`,
    );
  }
  // En liste d'attente, le check-in rend éligible au remplacement d'un absent.
  const status = participant.status === 'waitlist' ? 'waitlist' : 'checked_in';
  await tournamentRef(tournament.id)
    .collection('participants')
    .doc(participant.id)
    .set({ status, checkedInAt: now }, { merge: true });
  res.json({ status });
});

// --- Admin ---------------------------------------------------------------

// POST /tournaments/:id/check-in/close → clôt le check-in maintenant
registrationsRouter.post<Params>('/check-in/close', requireAdmin, async (req, res) => {
  await openTournament(req.params.tournamentId);
  await closeCheckIn(req.params.tournamentId);
  res.json({ ok: true });
});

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

// POST /tournaments/:id/participants/:pid/disqualify { reason } → modération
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
    if (tournament.matches.length === 0) {
      // Avant le lancement : retiré du tournoi, sa place revient à la liste d'attente.
      await ref.set({ status: 'rejected' }, { merge: true });
      await audit('participant_removed', admin.uid, tournament.id, {
        participantId: participant.id,
        reason,
      });
      await fillFromWaitlist(tournament.id, 'registered');
    } else {
      // Pendant le tournoi : il perd par forfait ses matchs restants (recalcul automatique).
      await ref.set({ status: 'disqualified' }, { merge: true });
      await audit('disqualification', admin.uid, tournament.id, {
        participantId: participant.id,
        reason,
      });
      await onResultsChanged(tournament.id, admin.uid);
    }
    res.json({ ok: true });
  },
);
