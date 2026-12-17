// Routes des Pick'em : questions disponibles et création (admin), réponses (connecté).

import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../audit.js';
import { currentUser, requireAdmin, requireUser } from '../auth.js';
import { HttpError } from '../errors.js';
import { onResultsChanged } from '../results/onResultsChanged.js';
import { isoDate, parse, toDate } from '../validation.js';
import { availableQuestions, checkAnswer } from './engine.js';
import {
  answerRef,
  loadPickemData,
  loadPickemParticipants,
  newQuestion,
  questionsRef,
  type QuestionDoc,
} from './store.js';

export const pickemsRouter = Router({ mergeParams: true });

type Params = { tournamentId: string };

// GET /tournaments/:id/pickems/available → questions qu'on peut encore poser (admin).
// Seules les questions résolubles avec les données de ce tournoi sont proposées.
pickemsRouter.get<Params>('/available', requireAdmin, async (req, res) => {
  const { tournamentId } = req.params;
  const [data, existing] = await Promise.all([
    loadPickemData(tournamentId),
    questionsRef(tournamentId).get(),
  ]);
  const created = new Set(existing.docs.map((doc) => doc.id));
  res.json(availableQuestions(data).filter((q) => !created.has(q.id)));
});

// POST /tournaments/:id/pickems { questionId, points, closesAt } → crée la question (admin)
pickemsRouter.post<Params>('/', requireAdmin, async (req, res) => {
  const admin = currentUser(res);
  const { tournamentId } = req.params;
  const body = parse(
    z.object({
      questionId: z.string().min(1, 'Choisissez une question'),
      points: z
        .number({ error: 'Indiquez un nombre de points (ex. 10)' })
        .int()
        .min(1, 'Au moins 1 point')
        .max(1000, '1000 points maximum'),
      closesAt: isoDate,
    }),
    req.body,
  );

  // Une question déjà close au moment où on la pose ne servirait à rien.
  if (body.closesAt <= new Date()) {
    throw new HttpError(400, 'La clôture doit être dans le futur', {
      closesAt: 'Choisissez une date à venir (par exemple la fin du prochain tour)',
    });
  }
  const data = await loadPickemData(tournamentId);
  const definition = availableQuestions(data).find((q) => q.id === body.questionId);
  if (!definition) {
    throw new HttpError(
      400,
      'Cette question ne peut pas être résolue avec les données de ce tournoi',
      { questionId: 'Question indisponible pour ce tournoi' },
    );
  }
  const ref = questionsRef(tournamentId).doc(definition.id);
  if ((await ref.get()).exists) throw new HttpError(409, 'Cette question est déjà posée');

  await ref.set(
    newQuestion(definition, {
      points: body.points,
      closesAt: body.closesAt,
      createdBy: admin.uid,
    }),
  );
  await audit('pickem_created', admin.uid, tournamentId, {
    questionId: definition.id,
    title: definition.title,
    points: body.points,
    closesAt: body.closesAt,
  });
  // Tournoi déjà terminé : la question est résolue tout de suite (et les classements suivent).
  await onResultsChanged(tournamentId);
  res.status(201).json({ id: definition.id });
});

// PUT /tournaments/:id/pickems/:questionId/answer { answer } → répondre (tout utilisateur connecté)
pickemsRouter.put<Params & { questionId: string }>(
  '/:questionId/answer',
  requireUser,
  async (req, res) => {
    const user = currentUser(res);
    const { tournamentId, questionId } = req.params;
    const snapshot = await questionsRef(tournamentId).doc(questionId).get();
    if (!snapshot.exists) throw new HttpError(404, 'Question introuvable');
    const question = snapshot.data() as QuestionDoc;

    // Verrouillage sur l'horloge du serveur, jamais celle du client.
    if (question.status !== 'open' || toDate(question.closesAt)! <= new Date()) {
      throw new HttpError(409, 'Ce Pick’em est clos : il n’accepte plus de réponse');
    }
    // Seules les réponses « participant » ont besoin de lire les participants (quotas Firestore).
    const needsParticipants = question.answerType.startsWith('participant');
    const participants = needsParticipants ? await loadPickemParticipants(tournamentId) : [];
    const checked = checkAnswer(question, req.body?.answer, { participants });
    if ('error' in checked) throw new HttpError(400, checked.error, { answer: checked.error });

    await answerRef(tournamentId, questionId, user.uid).set({
      tournamentId,
      questionId,
      userId: user.uid,
      answer: checked.answer,
      answeredAt: new Date(),
      outcome: 'pending',
      points: 0,
    });
    res.json({ answer: checked.answer });
  },
);
