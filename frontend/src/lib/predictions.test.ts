import { describe, expect, it } from 'vitest';
import {
  crowdText,
  exactScores,
  exactScoreToSend,
  isOpen,
  predictionOutcomeText,
} from './predictions';
import type { Match } from './types';

const match = (overrides: Partial<Match> = {}): Match => ({
  id: 'm',
  phaseId: 'p',
  group: null,
  round: 1,
  roundName: 'Demi-finale',
  status: 'upcoming',
  winnerId: null,
  forfeit: false,
  slots: [
    { participantId: 'a', score: null },
    { participantId: 'b', score: null },
  ],
  bestOf: 3,
  ...overrides,
});
const at = (ms: number) => ({ toMillis: () => ms }) as never;

describe('isOpen', () => {
  it('ouvert avant le début, fermé après ou une fois le match appelé', () => {
    expect(isOpen(match(), 1000)).toBe(true);
    expect(isOpen(match({ startAt: at(2000) }), 1000)).toBe(true);
    expect(isOpen(match({ startAt: at(500) }), 1000)).toBe(false);
    expect(isOpen(match({ status: 'ongoing' }), 1000)).toBe(false);
    expect(
      isOpen(
        match({
          slots: [
            { participantId: 'a', score: null },
            { participantId: null, score: null },
          ],
        }),
        1000,
      ),
    ).toBe(false);
  });
});

describe('exactScores', () => {
  it('scores possibles selon le BO', () => {
    expect(exactScores(match({ bestOf: 5 }))).toEqual([
      { winner: 3, loser: 0 },
      { winner: 3, loser: 1 },
      { winner: 3, loser: 2 },
    ]);
    expect(exactScores(match({ bestOf: 1 }))).toEqual([]);
  });
});

describe('textes', () => {
  it('répartition et résultat en toutes lettres', () => {
    const names: Record<string, string> = { a: 'Alpha', b: 'Beta' };
    expect(
      crowdText(
        {
          total: 3,
          shares: [
            { participantId: 'a', votes: 2, percent: 67 },
            { participantId: 'b', votes: 1, percent: 33 },
          ],
        },
        (id) => names[id]!,
      ),
    ).toBe('67 % Alpha · 33 % Beta (3 pronostics)');
    expect(crowdText(undefined, () => '')).toBe('Aucun pronostic pour le moment');
    expect(predictionOutcomeText({ outcome: 'correct', points: 15, exact: true })).toBe(
      '✓ Bon pronostic, score exact : +15 points',
    );
    expect(predictionOutcomeText({ outcome: 'wrong', points: 0, exact: false })).toContain('faux');
  });
});

describe('exactScoreToSend', () => {
  it('garde le score déjà enregistré si seul le vainqueur change', () => {
    expect(exactScoreToSend(undefined, { winner: 2, loser: 1 })).toBe('2-1');
  });
  it('prend le score choisi, y compris « Pas de score exact »', () => {
    expect(exactScoreToSend('2-0', { winner: 2, loser: 1 })).toBe('2-0');
    expect(exactScoreToSend('', { winner: 2, loser: 1 })).toBe('');
  });
  it('aucun score ni choix : pas de score exact', () => {
    expect(exactScoreToSend(undefined, null)).toBe('');
  });
});
