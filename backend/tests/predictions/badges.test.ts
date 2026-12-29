import { describe, expect, it } from 'vitest';
import { awardBadges, bestStreak } from '../../src/predictions/badges.js';
import { seasonOf } from '../../src/predictions/seasons.js';
import type { Outcome } from '../../src/predictions/types.js';

const row = (userId: string, rank: number, points: number, exact = 0) => ({
  userId,
  rank,
  points,
  exact,
  correct: 0,
  wrong: 0,
});
const award = (
  rows: ReturnType<typeof row>[],
  outcomes: [string, Outcome[]][] = [],
  perfect: string[] = [],
) => awardBadges({ rows, outcomes: new Map(outcomes), perfectBrackets: new Set(perfect) });

describe('badges', () => {
  it('série : un pronostic faux la casse, un match annulé non', () => {
    expect(bestStreak(['correct', 'correct', 'void', 'correct', 'wrong', 'correct'])).toBe(3);
    expect(bestStreak([])).toBe(0);
  });

  it('meilleur pronostiqueur (partagé en cas d’égalité) et podium', () => {
    expect(award([row('a', 1, 30), row('b', 1, 30), row('c', 3, 10), row('d', 4, 5)])).toEqual({
      a: ['best'],
      b: ['best'],
      c: ['podium'],
    });
  });

  it('pas de classement récompensé à moins de 3 joueurs, ni sans point', () => {
    expect(award([row('a', 1, 30), row('b', 2, 10)])).toEqual({});
    expect(award([row('a', 1, 0), row('b', 1, 0), row('c', 1, 0)])).toEqual({});
  });

  it('série de 10 remplace série de 5 ; arbre parfait passe en premier', () => {
    const ten = Array<Outcome>(10).fill('correct');
    expect(
      award(
        [row('a', 1, 50, 3), row('b', 2, 40)],
        [
          ['a', ten],
          ['b', ten.slice(0, 5)],
        ],
        ['a'],
      ),
    ).toEqual({ a: ['perfect_bracket', 'streak_10', 'sharpshooter'], b: ['streak_5'] });
  });
});

describe('saisons', () => {
  it('de septembre à août', () => {
    expect(seasonOf(new Date('2026-08-31T12:00:00Z'))).toBe('2025-2026');
    expect(seasonOf(new Date('2026-09-01T12:00:00Z'))).toBe('2026-2027');
    expect(seasonOf(new Date('2027-01-20T12:00:00Z'))).toBe('2026-2027');
    expect(seasonOf(null)).toBeNull();
  });
});
