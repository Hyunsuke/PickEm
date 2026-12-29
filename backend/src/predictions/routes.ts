// Routes des pronostics : pronostiquer un match ou un arbre complet (tout utilisateur connecté),
// barème et mode de pronostic du tournoi (admin).

import { Router } from 'express';
import { z } from 'zod';
import { currentUser, requireAdmin, requireUser } from '../auth.js';
import { HttpError } from '../errors.js';
import { onResultsChanged } from '../results/onResultsChanged.js';
import type { MatchDoc } from '../tournaments/model.js';
import { loadTournament, tournamentRef } from '../tournaments/store.js';
import { parse } from '../validation.js';
import { walkBracket } from './bracket.js';
import { isMatchLocked, isPhaseLocked } from './lock.js';
import { isElimination, modeOf } from './modes.js';
import { validateRules } from './rules.js';
import { predictionRef, saveBracket, scheduleCrowd, toMatchResult } from './store.js';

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

const mode = z.enum(['match', 'bracket', 'both'], { error: 'Mode de pronostic inconnu' });

// PUT /tournaments/:id/predictions/modes { mode, phases } → mode du tournoi et de ses phases
predictionsRouter.put<Params>('/modes', requireAdmin, async (req, res) => {
  const body = parse(z.object({ mode, phases: z.record(z.string(), mode).default({}) }), req.body);
  const tournament = await loadTournament(req.params.tournamentId);
  if (tournament.data.readOnly) {
    throw new HttpError(
      409,
      'Tournoi importé : la source ne donne pas les liens de l’arbre, seul le mode match par match est possible',
    );
  }
  // Une fois l'arbre généré, des spectateurs ont pu pronostiquer : le mode ne change plus.
  if (tournament.matches.length > 0) {
    throw new HttpError(409, 'Le tournoi est lancé : le mode de pronostic ne peut plus changer');
  }
  for (const phaseId of Object.keys(body.phases)) {
    const phase = tournament.phases.find((p) => p.id === phaseId);
    if (!phase) throw new HttpError(400, 'Phase introuvable dans ce tournoi');
    if (!isElimination(phase.format) && body.phases[phaseId] !== 'match') {
      throw new HttpError(400, `« ${phase.name} » n’a pas d’arbre : match par match uniquement`, {
        [`phases.${phaseId}`]: 'Pas d’arbre dans cette phase',
      });
    }
  }
  await tournamentRef(tournament.id).set({ predictions: body }, { merge: true });
  res.json(body);
});

// PUT /tournaments/:id/predictions/brackets/:phaseId { picks } → pronostiquer tout un arbre
predictionsRouter.put<Params & { phaseId: string }>(
  '/brackets/:phaseId',
  requireUser,
  async (req, res) => {
    const user = currentUser(res);
    const { tournamentId, phaseId } = req.params;
    const { picks } = parse(z.object({ picks: z.record(z.string(), z.string()) }), req.body);

    const ref = tournamentRef(tournamentId);
    const [tournament, phase, snapshot] = await Promise.all([
      ref.get(),
      ref.collection('phases').doc(phaseId).get(),
      ref.collection('matches').where('phaseId', '==', phaseId).get(),
    ]);
    if (!tournament.exists || !phase.exists) throw new HttpError(404, 'Phase introuvable');
    const format = String(phase.data()!.format);
    if (modeOf(tournament.data()!.predictions, { id: phaseId, format }) === 'match') {
      throw new HttpError(409, 'Cette phase se pronostique match par match');
    }
    const matches = snapshot.docs.map((doc) => ({ ...(doc.data() as MatchDoc), id: doc.id }));
    const played = matches.filter((m) => !m.bye);
    const waiting = played.some((m) =>
      m.slots.some((s) => s.source?.type === 'qualified' && s.participantId === null),
    );
    if (matches.length === 0 || waiting) {
      throw new HttpError(409, 'Les participants de cet arbre ne sont pas encore connus');
    }
    // Verrouillage sur l'horloge du serveur, au premier match de la phase.
    if (isPhaseLocked(played.map(toMatchResult as never), new Date())) {
      throw new HttpError(409, 'La phase a commencé : son arbre ne se pronostique plus');
    }

    const steps = walkBracket(matches, picks);
    const toPick = steps.filter((step) => step.toPick);
    const missing = steps.filter((step) => step.winnerId === undefined);
    if (missing.length > 0) {
      throw new HttpError(400, 'Arbre incomplet : choisissez un vainqueur pour chaque match', {
        picks: `Il manque ${missing.length} match${missing.length > 1 ? 's' : ''}`,
      });
    }
    const clean = Object.fromEntries(toPick.map((step) => [step.match.id, step.winnerId!]));
    await saveBracket(tournamentId, user.uid, phaseId, clean);
    res.json({ picks: clean });
  },
);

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
  if (data.bracketOnly) {
    throw new HttpError(409, 'Cette phase se pronostique en arbre complet, avant son début');
  }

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
