// Pick'em côté web : forme des documents Firestore et textes affichés.
// Référence : docs/technique/modele-donnees.md (questions et réponses Pick'em).
import type { Timestamp } from 'firebase/firestore';

export type AnswerType = 'choice' | 'participant' | 'participants' | 'number' | 'boolean';
export type Answer = string | string[] | number | boolean;

export interface Question {
  id: string;
  category: string;
  title: string;
  answerType: AnswerType;
  choices: string[];
  /** Top N : nombre de participants à choisir. */
  size: number | null;
  /** Réponse libre : `choices` ne sont que des suggestions. */
  open?: boolean;
  points: number;
  closesAt: Timestamp;
  status: 'open' | 'resolved' | 'cancelled';
  correctAnswer: Answer | null;
  cancelReason: string | null;
  stats: { answers: number; correct: number };
}

export interface MyAnswer {
  questionId: string;
  answer: Answer;
  outcome: 'pending' | 'correct' | 'wrong' | 'void';
  points: number;
}

/** Question proposée par le constructeur (avant création). */
export interface AvailableQuestion {
  id: string;
  category: string;
  title: string;
}

/** Une réponse en texte : noms des participants, « Oui » / « Non »… */
export function answerText(
  question: Pick<Question, 'answerType'>,
  answer: Answer,
  nameOf: (id: string) => string,
) {
  if (typeof answer === 'boolean') return answer ? 'Oui' : 'Non';
  if (typeof answer === 'number') return String(answer);
  const values = Array.isArray(answer) ? answer : [answer];
  const isParticipant =
    question.answerType === 'participant' || question.answerType === 'participants';
  const texts = values.map((v) => (isParticipant ? nameOf(v) : v));
  // Top N : une composition (« A, B, C ») ; sinon des égalités (« A ou B »).
  return texts.join(question.answerType === 'participants' ? ', ' : ' ou ');
}

/** Résultat de ma réponse, écrit en toutes lettres (jamais seulement par une couleur). */
export function outcomeText(answer: MyAnswer, question: Pick<Question, 'points'>) {
  if (answer.outcome === 'correct') return `✓ Bonne réponse : +${answer.points} points`;
  if (answer.outcome === 'void') return 'Question annulée : votre réponse ne compte pas';
  if (answer.outcome === 'pending') return 'En attente du résultat';
  return answer.points > 0
    ? `◐ En partie juste : +${answer.points} points sur ${question.points}`
    : '✗ Mauvaise réponse : 0 point';
}

/** Taux de réussite, ex. « 42 % de bonnes réponses (5 sur 12) ». */
export function successText(stats: Question['stats']) {
  if (stats.answers === 0) return 'Personne n’a répondu';
  const rate = Math.round((stats.correct / stats.answers) * 100);
  return `${rate} % de bonnes réponses (${stats.correct} sur ${stats.answers})`;
}
