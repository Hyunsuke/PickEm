// Déroulement des matchs : saisie et correction des scores par l'admin.

import { Router } from 'express';
import { audit } from '../audit.js';
import { currentUser, requireAdmin } from '../auth.js';
import { HttpError } from '../errors.js';
import { notify } from '../notifications.js';
import { onResultsChanged } from '../results/onResultsChanged.js';
import { parse } from '../validation.js';
import type { EngineFormat, EnginePhase } from './engine/index.js';
import type { MatchDoc } from './model.js';
import { recordResult, resultSchema, ResultError, type ResultInput } from './results.js';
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

const label = (tournament: LoadedTournament, match: MatchDoc) => {
  const names = participantsOf(match).map(
    (id) => tournament.participants.find((p) => p.id === id)?.name ?? '?',
  );
  return `${match.roundName} : ${names.join(' contre ')}`;
};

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
    updated = recordResult(match, input, phase.format as EngineFormat, phase.settings, game);
  } catch (error) {
    if (error instanceof ResultError) throw new HttpError(400, error.message);
    throw error;
  }
  const isCorrection = match.status === 'finished' && !match.bye && !match.skipped;
  await matchRef(tournament.id, match.id).set(
    { ...engineFields(updated), forfeitReason: null, ...extra },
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
