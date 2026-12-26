// Routes des pronostics match par match : pronostiquer (tout utilisateur connecté) et
// barème du tournoi (admin).

import { Router } from 'express';
import { z } from 'zod';
import { currentUser, requireAdmin, requireUser } from '../auth.js';
import { HttpError } from '../errors.js';
import { onResultsChanged } from '../results/onResultsChanged.js';
import { tournamentRef } from '../tournaments/store.js';
import { parse } from '../validation.js';
import { isMatchLocked } from './lock.js';
import { validateRules } from './rules.js';
import { predictionRef, scheduleCrowd, toMatchResult } from './store.js';

export const predictionsRouter = Router({ mergeParams: true });

type Params = { tournamentId: string };

// PUT /tournaments/:id/predictions/scoring { winnerPoints, exactScoreBonus, bracketPoints, roundGrowth }
predictionsRouter.put<Params>('/scoring', requireAdmin, async (req, res) => {
  const errors = validateRules(req.body ?? {});
  if (errors.length > 0) {
    throw new HttpError(
      400,
      errors[0]!.message,
      Object.fromEntries(errors.map((e) => [e.field, e.message])),
    );
  }
  const { winnerPoints, exactScoreBonus, bracketPoints, roundGrowth } = req.body;
  const ref = tournamentRef(req.params.tournamentId);
  if (!(await ref.get()).exists) throw new HttpError(404, 'Tournoi introuvable');
  await ref.set(
    { scoring: { winnerPoints, exactScoreBonus, bracketPoints, roundGrowth } },
    { merge: true },
  );
  // Les points déjà gagnés sont recalculés avec le nouveau barème, dans la même file que les
  // résultats : deux recalculs en même temps fausseraient les totaux mis à jour par différence.
  await onResultsChanged(req.params.tournamentId, currentUser(res).uid);
  res.json({ ok: true });
});

const predictionSchema = z.object({
  winnerId: z.string().min(1, 'Choisissez le vainqueur'),
  /** Score exact facultatif, vu du vainqueur : 2-1 = { winner: 2, loser: 1 }. */
  score: z
    .object({ winner: z.number().int().min(1).max(99), loser: z.number().int().min(0).max(98) })
    .refine((s) => s.winner > s.loser, {
      message: 'Le vainqueur doit avoir plus de manches que le perdant (ex. 2-1)',
    })
    .nullable()
    .default(null),
});

// PUT /tournaments/:id/predictions/:matchId { winnerId, score? } → pronostiquer ou modifier
predictionsRouter.put<Params & { matchId: string }>('/:matchId', requireUser, async (req, res) => {
  const user = currentUser(res);
  const { tournamentId, matchId } = req.params;
  const body = parse(predictionSchema, req.body);

  // On ne lit que le match concerné : des milliers de spectateurs peuvent voter en même temps.
  const snapshot = await tournamentRef(tournamentId).collection('matches').doc(matchId).get();
  if (!snapshot.exists) throw new HttpError(404, 'Match introuvable');
  const data = snapshot.data()!;
  const match = toMatchResult({ ...data, id: matchId });

  // Verrouillage sur l'horloge du serveur, jamais celle du client.
  if (isMatchLocked(match, new Date())) {
    throw new HttpError(409, 'Le match a commencé : les pronostics sont fermés');
  }
  const ids = match.slots.map((s) => s.participantId);
  if (data.bye || data.skipped || ids.includes(null)) {
    throw new HttpError(409, 'Les participants de ce match ne sont pas encore connus');
  }
  if (!ids.includes(body.winnerId)) {
    throw new HttpError(400, 'Choisissez un participant de ce match', {
      winnerId: 'Participant absent de ce match',
    });
  }
  if (body.score) {
    const toWin = Math.ceil(Number(data.bestOf ?? 0) / 2);
    if (ids.length !== 2) {
      throw new HttpError(400, 'Pas de score exact en FFA : choisissez seulement le vainqueur', {
        score: 'Score exact réservé aux duels',
      });
    }
    if (toWin > 0 && body.score.winner !== toWin) {
      throw new HttpError(400, `En BO${data.bestOf}, le vainqueur gagne ${toWin} manches`, {
        score: `Score attendu : ${toWin}-0 à ${toWin}-${toWin - 1}`,
      });
    }
  }

  await predictionRef(tournamentId, user.uid, matchId).set({
    tournamentId,
    userId: user.uid,
    kind: 'match',
    matchId,
    winnerId: body.winnerId,
    score: body.score,
    updatedAt: new Date(),
    outcome: 'pending',
    points: 0,
    exact: false,
  });
  scheduleCrowd(tournamentId, matchId);
  res.json({ winnerId: body.winnerId, score: body.score });
});
