// Déroulement des matchs : planning, appel, saisie des scores par l'admin, déclaration
// par les participants avec double confirmation, litiges, forfaits.

import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../audit.js';
import { currentUser, requireAdmin, requireUser } from '../auth.js';
import { HttpError } from '../errors.js';
import { notify } from '../notifications.js';
import { onResultsChanged } from '../results/onResultsChanged.js';
import { isoDate, parse } from '../validation.js';
import type { EngineFormat, EnginePhase } from './engine/index.js';
import { deleteEvidence, evidenceFileSchema, readEvidence, saveEvidence } from './evidence.js';
import type { MatchDoc } from './model.js';
import {
  recordForfeit,
  recordResult,
  resultSchema,
  ResultError,
  type ResultInput,
} from './results.js';
import {
  assertInternal,
  engineFields,
  loadGame,
  loadTournament,
  tournamentRef,
  userIdsOf,
  type LoadedTournament,
} from './store.js';

export const matchesRouter = Router({ mergeParams: true });

type Params = { tournamentId: string; matchId: string };

async function loadMatch(tournamentId: string, matchId: string) {
  const tournament = await loadTournament(tournamentId);
  assertInternal(tournament);
  const match = tournament.matches.find((m) => m.id === matchId);
  if (!match) throw new HttpError(404, 'Match introuvable');
  const phase = tournament.phases.find((p) => p.id === match.phaseId) as EnginePhase | undefined;
  if (!phase) throw new HttpError(404, 'Étape introuvable');
  return { tournament, match, phase };
}

const matchRef = (tournamentId: string, matchId: string) =>
  tournamentRef(tournamentId).collection('matches').doc(matchId);

const participantsOf = (match: MatchDoc) =>
  match.slots.map((slot) => slot.participantId).filter((id): id is string => id !== null);

/** Vrai si ce compte joue ce match (seul ou dans une équipe). */
const isMatchPlayer = (tournament: LoadedTournament, match: MatchDoc, uid: string) =>
  tournament.participants.some(
    (p) => participantsOf(match).includes(p.id) && p.memberIds.includes(uid),
  );

const label = (tournament: LoadedTournament, match: MatchDoc) => {
  const names = participantsOf(match).map(
    (id) => tournament.participants.find((p) => p.id === id)?.name ?? '?',
  );
  return `${match.roundName} : ${names.join(' contre ')}`;
};

/** Manches et statistiques du match : celles enregistrées, sinon celles déclarées par un joueur. */
const knownGames = (match: Pick<MatchDoc, 'games' | 'reports'>) =>
  match.games.length > 0
    ? match.games
    : (Object.values(match.reports ?? {}).findLast((r) => r.games?.length)?.games ?? []);

/** Applique un résultat validé, journalise une correction, lance la chaîne de recalcul. */
async function applyResult(
  tournament: LoadedTournament,
  match: MatchDoc,
  phase: EnginePhase,
  input: ResultInput,
  actorId: string,
  extra: Partial<MatchDoc> = {},
) {
  const game = await loadGame(tournament.data.gameId);
  let updated;
  try {
    updated = recordResult(
      { ...match, games: knownGames(match) },
      input,
      phase.format as EngineFormat,
      phase.settings,
      game,
    );
  } catch (error) {
    if (error instanceof ResultError) throw new HttpError(400, error.message);
    throw error;
  }
  const isCorrection = match.status === 'finished' && !match.bye && !match.skipped;
  await matchRef(tournament.id, match.id).set(
    // resultAt : heure du résultat (« derniers résultats » du dashboard).
    { ...engineFields(updated), forfeitReason: null, resultAt: new Date(), ...extra },
    { merge: true },
  );
  if (isCorrection) {
    await audit('score_correction', actorId, tournament.id, {
      matchId: match.id,
      before: { winnerId: match.winnerId, scores: match.slots.map((s) => s.score) },
      after: { winnerId: updated.winnerId, scores: updated.slots.map((s) => s.score) },
    });
  }
  await onResultsChanged(tournament.id, actorId);
  await notify(userIdsOf(tournament.participants, participantsOf(match)), {
    type: 'result_confirmed',
    message: `Résultat enregistré — ${label(tournament, match)}`,
    tournamentId: tournament.id,
    matchId: match.id,
  });
}

// PUT /tournaments/:id/matches/:matchId/result { scores | ranking, games } → saisie ou correction (admin)
matchesRouter.put<Params>('/:matchId/result', requireAdmin, async (req, res) => {
  const admin = currentUser(res);
  const input = parse(resultSchema, req.body);
  const { tournament, match, phase } = await loadMatch(req.params.tournamentId, req.params.matchId);
  await applyResult(tournament, match, phase, input, admin.uid, {
    reports: {},
    dispute: match.dispute
      ? { ...match.dispute, status: 'resolved', decision: 'Score saisi par l’admin' }
      : null,
  });
  res.json({ ok: true });
});

// POST /tournaments/:id/matches/:matchId/report { scores | ranking } → déclaration d'un participant.
// Quand tous les participants ont déclaré le même résultat, il est validé ; sinon un litige s'ouvre.
matchesRouter.post<Params>('/:matchId/report', requireUser, async (req, res) => {
  const user = currentUser(res);
  const input = parse(resultSchema, req.body);
  const { tournament, match, phase } = await loadMatch(req.params.tournamentId, req.params.matchId);
  if (match.status === 'finished')
    throw new HttpError(409, 'Résultat déjà validé : ouvrez un litige pour le contester');
  if (match.dispute?.status === 'open')
    throw new HttpError(409, 'Un litige est en cours : l’admin va trancher');

  const reporter = tournament.participants.find(
    (p) => participantsOf(match).includes(p.id) && p.memberIds.includes(user.uid),
  );
  if (!reporter)
    throw new HttpError(403, 'Seuls les participants du match peuvent déclarer le score');
  if (reporter.captainId && reporter.captainId !== user.uid) {
    throw new HttpError(403, 'C’est le capitaine qui déclare le score de l’équipe');
  }
  // Vérifie le résultat tout de suite (BO, format…) pour donner une erreur claire.
  try {
    recordResult(
      match,
      input,
      phase.format as EngineFormat,
      phase.settings,
      await loadGame(tournament.data.gameId),
    );
  } catch (error) {
    if (error instanceof ResultError) throw new HttpError(400, error.message);
    throw error;
  }

  const reports = {
    ...match.reports,
    [reporter.id]: {
      scores: input.scores,
      ranking: input.ranking,
      games: input.games ?? [],
      by: user.uid,
      at: new Date(),
    },
  };
  const ids = participantsOf(match);
  const all = ids.every((id) => reports[id]);
  const key = (r: (typeof reports)[string]) => JSON.stringify([r.scores, r.ranking]);
  const agree = all && new Set(ids.map((id) => key(reports[id]!))).size === 1;

  if (agree) {
    // Manches et statistiques : celles de la dernière déclaration qui en contient.
    const games = input.games?.length ? input.games : null;
    await applyResult(tournament, { ...match, reports }, phase, { ...input, games }, user.uid, {
      reports,
    });
    res.json({ status: 'confirmed' });
    return;
  }
  if (all) {
    const dispute = {
      status: 'open' as const,
      reason: 'Les participants ont déclaré des scores différents',
      evidenceUrl: null,
      evidenceFile: null,
      openedBy: 'system',
      openedAt: new Date(),
      decision: null,
    };
    await matchRef(tournament.id, match.id).set({ reports, dispute }, { merge: true });
    await notify(userIdsOf(tournament.participants, ids), {
      type: 'dispute_opened',
      message: `Scores différents — ${label(tournament, match)} : un admin va trancher`,
      tournamentId: tournament.id,
      matchId: match.id,
    });
    res.json({ status: 'disputed' });
    return;
  }
  await matchRef(tournament.id, match.id).set({ reports }, { merge: true });
  res.json({ status: 'waiting_confirmation' });
});

// POST /tournaments/:id/matches/:matchId/dispute { reason, evidenceUrl?, evidenceFile? }
// → ouvrir un litige, avec une preuve en lien et/ou en pièce jointe
matchesRouter.post<Params>('/:matchId/dispute', requireUser, async (req, res) => {
  const user = currentUser(res);
  const body = parse(
    z.object({
      reason: z
        .string()
        .trim()
        .min(10, 'Expliquez le problème en au moins 10 caractères')
        .max(1000),
      evidenceUrl: z
        .url({ protocol: /^https?$/, error: 'Lien de preuve invalide (ex. https://…/capture.png)' })
        .nullable()
        .default(null),
      evidenceFile: evidenceFileSchema.nullable().default(null),
    }),
    req.body,
  );
  const { tournament, match } = await loadMatch(req.params.tournamentId, req.params.matchId);
  if (!isMatchPlayer(tournament, match, user.uid))
    throw new HttpError(403, 'Seuls les participants du match peuvent ouvrir un litige');
  if (match.dispute?.status === 'open')
    throw new HttpError(409, 'Un litige est déjà ouvert sur ce match');

  const evidenceFile = body.evidenceFile
    ? await saveEvidence(body.evidenceFile, {
        tournamentId: tournament.id,
        matchId: match.id,
        uploadedBy: user.uid,
      })
    : null;
  const dispute = {
    status: 'open',
    reason: body.reason,
    evidenceUrl: body.evidenceUrl,
    evidenceFile,
    openedBy: user.uid,
    openedAt: new Date(),
    decision: null,
  };
  try {
    await matchRef(tournament.id, match.id).set({ dispute }, { merge: true });
  } catch (error) {
    // Litige non enregistré : on ne garde pas un fichier rattaché à rien.
    if (evidenceFile) await deleteEvidence(evidenceFile.id);
    throw error;
  }
  // La pièce jointe d'un ancien litige sur ce match est remplacée : on la supprime.
  const previous = match.dispute?.evidenceFile;
  if (previous && previous.id !== evidenceFile?.id) await deleteEvidence(previous.id);
  await notify(userIdsOf(tournament.participants, participantsOf(match)), {
    type: 'dispute_opened',
    message: `Litige ouvert — ${label(tournament, match)}`,
    tournamentId: tournament.id,
    matchId: match.id,
  });
  res.status(201).json({ ok: true });
});

// GET /tournaments/:id/matches/:matchId/dispute/evidence → pièce jointe du litige
// (admin ou participants du match uniquement)
matchesRouter.get<Params>('/:matchId/dispute/evidence', requireUser, async (req, res) => {
  const user = currentUser(res);
  const { tournament, match } = await loadMatch(req.params.tournamentId, req.params.matchId);
  if (user.role !== 'admin' && !isMatchPlayer(tournament, match, user.uid)) {
    throw new HttpError(403, 'Seuls l’admin et les participants du match voient la preuve');
  }
  const file = match.dispute?.evidenceFile;
  if (!file) throw new HttpError(404, 'Ce litige n’a pas de pièce jointe');
  res
    .type(file.type)
    // nosniff : le navigateur respecte le type annoncé (pas d'exécution d'un faux fichier).
    .set('X-Content-Type-Options', 'nosniff')
    .set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`)
    .send(await readEvidence(file.id));
});

// POST /tournaments/:id/matches/:matchId/dispute/resolve { decision, result? } → l'admin tranche
matchesRouter.post<Params>('/:matchId/dispute/resolve', requireAdmin, async (req, res) => {
  const admin = currentUser(res);
  const body = parse(
    z.object({
      decision: z.string().trim().min(3, 'Expliquez la décision').max(1000),
      result: resultSchema.nullable().default(null),
    }),
    req.body,
  );
  const { tournament, match, phase } = await loadMatch(req.params.tournamentId, req.params.matchId);
  if (match.dispute?.status !== 'open')
    throw new HttpError(404, 'Aucun litige ouvert sur ce match');

  const dispute = { ...match.dispute, status: 'resolved' as const, decision: body.decision };
  await audit('dispute_decision', admin.uid, tournament.id, {
    matchId: match.id,
    reason: match.dispute.reason,
    decision: body.decision,
    result: body.result,
  });
  if (body.result) {
    await applyResult(tournament, match, phase, body.result, admin.uid, { dispute, reports: {} });
  } else {
    // Résultat maintenu : on ferme simplement le litige.
    await matchRef(tournament.id, match.id).set({ dispute }, { merge: true });
  }
  await notify(userIdsOf(tournament.participants, participantsOf(match)), {
    type: 'dispute_resolved',
    message: `Litige tranché — ${label(tournament, match)} : ${body.decision}`,
    tournamentId: tournament.id,
    matchId: match.id,
  });
  res.json({ ok: true });
});

// POST /tournaments/:id/matches/:matchId/forfeit { participantId, reason } → forfait, DQ ou retard
matchesRouter.post<Params>('/:matchId/forfeit', requireAdmin, async (req, res) => {
  const admin = currentUser(res);
  const body = parse(
    z.object({
      participantId: z.string().min(1),
      reason: z.enum(['forfeit', 'disqualification', 'late']),
    }),
    req.body,
  );
  const { tournament, match } = await loadMatch(req.params.tournamentId, req.params.matchId);
  let updated;
  try {
    updated = recordForfeit(match, body.participantId);
  } catch (error) {
    if (error instanceof ResultError) throw new HttpError(400, error.message);
    throw error;
  }
  await matchRef(tournament.id, match.id).set(
    { ...engineFields(updated), forfeitReason: body.reason, resultAt: new Date() },
    { merge: true },
  );
  if (body.reason === 'disqualification') {
    await tournamentRef(tournament.id)
      .collection('participants')
      .doc(body.participantId)
      .set({ status: 'disqualified' }, { merge: true });
  }
  await audit(
    body.reason === 'disqualification' ? 'disqualification' : 'forfeit',
    admin.uid,
    tournament.id,
    {
      matchId: match.id,
      participantId: body.participantId,
      reason: body.reason,
    },
  );
  await onResultsChanged(tournament.id, admin.uid);
  res.json({ ok: true });
});

const scheduleSchema = z.object({
  startAt: isoDate.nullable().optional(),
  durationMinutes: z
    .number()
    .int()
    .min(1)
    .max(24 * 60)
    .nullable()
    .optional(),
  station: z.string().trim().max(60).nullable().optional(),
});

// PATCH /tournaments/:id/matches/:matchId { startAt?, durationMinutes?, station? } → planning
matchesRouter.patch<Params>('/:matchId', requireAdmin, async (req, res) => {
  const body = parse(scheduleSchema, req.body);
  const { tournament, match } = await loadMatch(req.params.tournamentId, req.params.matchId);
  await matchRef(tournament.id, match.id).set(body, { merge: true });
  if (body.startAt !== undefined || body.station !== undefined) {
    const when = body.startAt
      ? body.startAt.toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })
      : 'à définir';
    await notify(userIdsOf(tournament.participants, participantsOf(match)), {
      type: 'schedule_changed',
      message: `Horaire modifié — ${label(tournament, match)} : ${when}${body.station ? `, ${body.station}` : ''}`,
      tournamentId: tournament.id,
      matchId: match.id,
    });
  }
  res.json({ ok: true });
});

// PATCH /tournaments/:id/matches/rounds/:phaseId/:round { startAt?, durationMinutes? } → tout un tour
matchesRouter.patch<{ tournamentId: string; phaseId: string; round: string }>(
  '/rounds/:phaseId/:round',
  requireAdmin,
  async (req, res) => {
    const body = parse(scheduleSchema.omit({ station: true }), req.body);
    const tournament = await loadTournament(req.params.tournamentId);
    assertInternal(tournament);
    const matches = tournament.matches.filter(
      (m) => m.phaseId === req.params.phaseId && m.round === Number(req.params.round),
    );
    if (matches.length === 0) throw new HttpError(404, 'Aucun match dans ce tour');
    for (const match of matches) await matchRef(tournament.id, match.id).set(body, { merge: true });
    if (body.startAt !== undefined) {
      await notify(userIdsOf(tournament.participants, matches.flatMap(participantsOf)), {
        type: 'schedule_changed',
        message: `Horaire modifié pour ${matches[0]!.roundName}`,
        tournamentId: tournament.id,
      });
    }
    res.json({ updated: matches.length });
  },
);

// POST /tournaments/:id/matches/:matchId/call → le match est appelé (il passe « en cours »)
matchesRouter.post<Params>('/:matchId/call', requireAdmin, async (req, res) => {
  const { tournament, match } = await loadMatch(req.params.tournamentId, req.params.matchId);
  if (match.status !== 'upcoming' || participantsOf(match).length < 2) {
    throw new HttpError(
      409,
      'Seul un match à venir dont les participants sont connus peut être appelé',
    );
  }
  await matchRef(tournament.id, match.id).set({ status: 'ongoing' }, { merge: true });
  await notify(userIdsOf(tournament.participants, participantsOf(match)), {
    type: 'match_called',
    message: `Votre match est appelé — ${label(tournament, match)}${match.station ? ` (${match.station})` : ''}`,
    tournamentId: tournament.id,
    matchId: match.id,
  });
  res.json({ ok: true });
});
