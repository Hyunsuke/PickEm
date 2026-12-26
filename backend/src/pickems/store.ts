// Pick'em dans Firestore : chargement des données d'un tournoi pour le moteur, et
// résolution des questions après chaque résultat (appelée par onResultsChanged).
//
// Stockage :
// - tournaments/{id}/pickems/{questionId} : les questions (publiques) ;
// - pickemAnswers/{tournamentId}_{questionId}_{userId} : les réponses (chacun lit les siennes).

import type { QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { audit } from '../audit.js';
import { db } from '../firebase.js';
import { notify } from '../notifications.js';
import { chunkedBatch, loadGame, loadTournament, tournamentRef } from '../tournaments/store.js';
import {
  resolveQuestion,
  scoreAnswer,
  type Answer,
  type Outcome,
  type PickemData,
  type QuestionDef,
} from './engine.js';

/** Document d'une question : la définition du moteur + barème, clôture et résultat. */
export interface QuestionDoc extends QuestionDef {
  points: number;
  closesAt: Date;
  status: 'open' | 'resolved' | 'cancelled';
  /** Bonne(s) réponse(s) une fois résolue. */
  correctAnswer: Answer | null;
  cancelReason: string | null;
  /** Nombre de réponses et de bonnes réponses (taux de réussite affiché). */
  stats: { answers: number; correct: number };
  createdBy: string;
  createdAt: Date;
  resolvedAt: Date | null;
}

/** Document d'une nouvelle question (utilisé par l'API et par les données de démo). */
export function newQuestion(
  definition: QuestionDef,
  options: { points: number; closesAt: Date; createdBy: string },
): QuestionDoc {
  return {
    ...definition,
    ...options,
    status: 'open',
    correctAnswer: null,
    cancelReason: null,
    stats: { answers: 0, correct: 0 },
    createdAt: new Date(),
    resolvedAt: null,
  };
}

export interface AnswerDoc {
  tournamentId: string;
  questionId: string;
  userId: string;
  answer: Answer;
  answeredAt: Date;
  outcome: Outcome;
  points: number;
}

export const questionsRef = (tournamentId: string) =>
  tournamentRef(tournamentId).collection('pickems');

export const answerRef = (tournamentId: string, questionId: string, userId: string) =>
  db.collection('pickemAnswers').doc(`${tournamentId}_${questionId}_${userId}`);

const INACTIVE = ['withdrawn', 'rejected', 'absent'];

/** Un participant, sous la forme attendue par le moteur. */
const toPickemParticipant = (id: string, p: Record<string, unknown>) => ({
  id,
  name: String(p.name),
  seed: (p.seed as number | null | undefined) ?? null,
  placement: (p.placement as number | null | undefined) ?? null,
  active: !INACTIVE.includes(String(p.status)),
});

/** Participants d'un tournoi, sans lire le reste du tournoi (réponses : quotas Firestore). */
export async function loadPickemParticipants(tournamentId: string) {
  const snapshot = await tournamentRef(tournamentId).collection('participants').get();
  return snapshot.docs.map((doc) => toPickemParticipant(doc.id, doc.data()));
}

/** Les données du tournoi, dans la forme attendue par le moteur (interne ou importé). */
export async function loadPickemData(tournamentId: string): Promise<PickemData> {
  const tournament = await loadTournament(tournamentId);
  const game = await loadGame(tournament.data.gameId);
  return {
    status: tournament.data.status,
    phases: tournament.phases,
    participants: tournament.participants.map((p) =>
      toPickemParticipant(p.id, p as unknown as Record<string, unknown>),
    ),
    matches: tournament.matches as unknown as PickemData['matches'],
    stats: game?.stats ?? [],
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Le tournoi n'est plus terminé (une correction a rouvert un match) : les questions déjà
 * résolues ou annulées repassent « en attente », sans bonne réponse ni points.
 */
async function reopenPickems(tournamentId: string, docs: QueryDocumentSnapshot[]) {
  for (const doc of docs) {
    const question = doc.data() as QuestionDoc;
    if (question.status === 'open') continue;
    const answers = await db
      .collection('pickemAnswers')
      .where('tournamentId', '==', tournamentId)
      .where('questionId', '==', doc.id)
      .get();
    const batch = chunkedBatch();
    for (const answer of answers.docs) {
      batch.set(answer.ref, { outcome: 'pending', points: 0 }, { merge: true });
    }
    batch.set(
      doc.ref,
      {
        status: 'open',
        correctAnswer: null,
        cancelReason: null,
        stats: { answers: answers.docs.length, correct: 0 },
        resolvedAt: null,
      },
      { merge: true },
    );
    await batch.commit();
    await audit('pickem_resolved', null, tournamentId, {
      questionId: doc.id,
      before: question.correctAnswer ?? null,
      after: null,
      reason: 'Tournoi de nouveau en cours après une correction',
    });
  }
}

/**
 * Résout les questions d'un tournoi terminé et met à jour les points de chaque réponse.
 * Recalcule tout à chaque appel : une correction de score met donc les points à jour.
 * Donnée manquante : question annulée, ceux qui ont répondu sont prévenus.
 */
export async function resolvePickems(tournamentId: string) {
  const questions = await questionsRef(tournamentId).get();
  if (questions.docs.length === 0) return;
  // Tant que le tournoi n'est pas terminé, on ne lit que son statut (quota Firestore).
  const status = (await tournamentRef(tournamentId).get()).data()?.status;
  if (status !== 'finished') {
    await reopenPickems(tournamentId, questions.docs);
    return;
  }
  const data = await loadPickemData(tournamentId);

  for (const doc of questions.docs) {
    const question = { ...(doc.data() as QuestionDoc), id: doc.id };
    const resolution = resolveQuestion(question, data);
    if (resolution.status === 'pending') continue;

    const answers = await db
      .collection('pickemAnswers')
      .where('tournamentId', '==', tournamentId)
      .where('questionId', '==', question.id)
      .get();
    // Lot sans limite de taille : une question peut avoir des milliers de réponses.
    const batch = chunkedBatch();
    let correct = 0;
    for (const answerDoc of answers.docs) {
      const answer = answerDoc.data() as AnswerDoc;
      const score = scoreAnswer(question, resolution, answer.answer, question.points);
      if (score.outcome === 'correct') correct++;
      if (answer.outcome !== score.outcome || answer.points !== score.points) {
        batch.set(answerDoc.ref, score, { merge: true });
      }
    }

    const update = {
      status: resolution.status,
      correctAnswer: resolution.status === 'resolved' ? resolution.correct : null,
      cancelReason: resolution.status === 'cancelled' ? resolution.reason : null,
      stats: { answers: answers.docs.length, correct },
    };
    const changed =
      question.status !== update.status ||
      !same(question.correctAnswer, update.correctAnswer) ||
      !same(question.stats, update.stats);
    if (changed) batch.set(doc.ref, { ...update, resolvedAt: new Date() }, { merge: true });
    await batch.commit();

    if (resolution.status === 'cancelled' && question.status !== 'cancelled') {
      await audit('pickem_cancelled', null, tournamentId, {
        questionId: question.id,
        reason: resolution.reason,
      });
      await notify(
        answers.docs.map((a) => (a.data() as AnswerDoc).userId),
        {
          type: 'pickem_cancelled',
          message: `Pick'em annulé — « ${question.title} » : ${resolution.reason}. Votre réponse ne compte pas.`,
          tournamentId,
        },
      );
    }
    if (resolution.status === 'resolved' && !same(question.correctAnswer, update.correctAnswer)) {
      await audit('pickem_resolved', null, tournamentId, {
        questionId: question.id,
        before: question.correctAnswer ?? null,
        after: update.correctAnswer,
      });
    }
  }
}
