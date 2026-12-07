import { describe, expect, it } from 'vitest';
import { computeStandings } from '../../src/tournaments/engine/standings.js';
import { DEFAULT_SETTINGS, type EngineMatch } from '../../src/tournaments/engine/types.js';

describe('classement et départage', () => {
  const settings = { ...DEFAULT_SETTINGS, seeding: 'manual' as const };
  const seeds = new Map([
    ['a', 1],
    ['b', 2],
    ['c', 3],
  ]);

  const match = (a: string, b: string, winner: string | null, score: [number, number]) =>
    ({
      id: `${a}${b}`,
      phaseId: 'x',
      group: 'A',
      round: 1,
      roundName: '',
      position: 0,
      bestOf: 3,
      status: 'finished',
      slots: [
        { participantId: a, score: score[0], source: null },
        { participantId: b, score: score[1], source: null },
      ],
      winnerId: winner,
      forfeit: false,
      bye: false,
      skipped: false,
      resetOf: null,
      games: [],
    }) as EngineMatch;

  it('points victoire / nul / défaite', () => {
    const rows = computeStandings(
      [match('a', 'b', 'a', [2, 0]), match('b', 'c', null, [1, 1]), match('a', 'c', 'c', [0, 2])],
      ['a', 'b', 'c'],
      settings,
      seeds,
    );
    expect(rows.map((r) => [r.participantId, r.points])).toEqual([
      ['c', 4],
      ['a', 3],
      ['b', 1],
    ]);
  });

  it('confrontation directe puis différence de manches', () => {
    // a et b à égalité de points ; b a battu a.
    const rows = computeStandings(
      [match('a', 'b', 'b', [1, 2]), match('a', 'c', 'a', [2, 0]), match('b', 'c', 'c', [0, 2])],
      ['a', 'b', 'c'],
      { ...settings, tiebreakers: ['head_to_head', 'game_difference'] },
      seeds,
    );
    // Les trois sont à 3 points ; la confrontation directe ne départage pas (1 victoire chacun),
    // la différence de manches oui : a +1, c 0, b -1.
    expect(rows.map((r) => r.participantId)).toEqual(['a', 'c', 'b']);
  });

  it('égalité parfaite : le seed départage en dernier recours', () => {
    const rows = computeStandings([], ['c', 'b', 'a'], settings, seeds);
    expect(rows.map((r) => r.participantId)).toEqual(['a', 'b', 'c']);
  });
});
