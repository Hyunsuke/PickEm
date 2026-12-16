import { describe, expect, it } from 'vitest';
import { answerText, outcomeText, successText } from './pickems';

const names: Record<string, string> = { a: 'Alpha', b: 'Beta' };
const nameOf = (id: string) => names[id] ?? id;

describe('answerText', () => {
  it('écrit les réponses en clair', () => {
    expect(answerText({ answerType: 'participant' }, ['a', 'b'], nameOf)).toBe('Alpha ou Beta');
    expect(answerText({ answerType: 'participants' }, ['a', 'b'], nameOf)).toBe('Alpha, Beta');
    expect(answerText({ answerType: 'choice' }, 'Ninja', nameOf)).toBe('Ninja');
    expect(answerText({ answerType: 'boolean' }, false, nameOf)).toBe('Non');
    expect(answerText({ answerType: 'number' }, 3, nameOf)).toBe('3');
  });
});

describe('outcomeText', () => {
  it('donne le résultat en toutes lettres', () => {
    const answer = { questionId: 'q', answer: 'a', points: 10 };
    expect(outcomeText({ ...answer, outcome: 'correct' }, { points: 10 })).toContain('+10 points');
    expect(outcomeText({ ...answer, outcome: 'wrong', points: 0 }, { points: 10 })).toContain(
      'Mauvaise réponse',
    );
    expect(outcomeText({ ...answer, outcome: 'wrong', points: 5 }, { points: 10 })).toContain(
      'En partie juste',
    );
    expect(outcomeText({ ...answer, outcome: 'void', points: 0 }, { points: 10 })).toContain(
      'annulée',
    );
  });
});

describe('successText', () => {
  it('affiche le taux de réussite', () => {
    expect(successText({ answers: 12, correct: 5 })).toBe('42 % de bonnes réponses (5 sur 12)');
    expect(successText({ answers: 0, correct: 0 })).toBe('Personne n’a répondu');
  });
});
