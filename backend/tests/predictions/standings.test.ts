import { describe, it, expect } from 'vitest';
import { crowdSplit } from '../../src/predictions/crowd.js';
import { DEFAULT_RULES } from '../../src/predictions/rules.js';
import { scoreAll } from '../../src/predictions/scoring.js';
import { computeStandings } from '../../src/predictions/standings.js';
import { finished, pick } from './helpers.js';

const context = {
  matches: new Map([
    ['m1', finished(3, 1, { id: 'm1' })],
    ['m2', finished(0, 2, { id: 'm2' })],
  ]),
  phaseFormats: { final: 'round_robin' as const },
  rules: DEFAULT_RULES,
};

describe('classement des pronostiqueurs', () => {
  const results = scoreAll(
    [
      pick('alice', 'kestrel', { winner: 3, loser: 1 }, 'm1'), // 15
      pick('alice', 'kestrel', null, 'm2'), // 0
      pick('bob', 'kestrel', null, 'm1'), // 10
      pick('bob', 'brume', { winner: 3, loser: 0 }, 'm2'), // 10 (score faux)
      pick('chloe', 'kestrel', null, 'm1'), // 10
      pick('chloe', 'brume', null, 'm2'), // 10
    ],
    context,
  );

  it('trie par points puis départage par scores exacts', () => {
    const standings = computeStandings(results);
    expect(standings.map((s) => [s.userId, s.points, s.rank])).toEqual([
      ['bob', 20, 1],
      ['chloe', 20, 1],
      ['alice', 15, 3],
    ]);
  });

  it('donne le même rang en cas d’égalité parfaite et saute le rang suivant', () => {
    const ranks = computeStandings(results).map((s) => s.rank);
    expect(ranks).toEqual([1, 1, 3]);
  });

  it('compte les bons vainqueurs, les scores exacts et les erreurs', () => {
    const alice = computeStandings(results).find((s) => s.userId === 'alice');
    expect(alice).toMatchObject({ correct: 1, exact: 1, wrong: 1 });
  });

  it('restreint le classement aux membres d’un groupe d’amis', () => {
    const group = computeStandings(results, ['alice', 'chloe', 'dan']);
    expect(group.map((s) => [s.userId, s.points, s.rank])).toEqual([
      ['chloe', 20, 1],
      ['alice', 15, 2],
      ['dan', 0, 3], // membre sans pronostic : présent avec 0 point
    ]);
  });
});

describe('répartition du public', () => {
  it('donne des pourcentages entiers dont la somme fait 100', () => {
    const votes = [
      pick('a', 'kestrel'),
      pick('b', 'kestrel'),
      pick('c', 'brume'),
      pick('d', 'kestrel', null, 'autre-match'),
    ];
    expect(crowdSplit(votes, 'm1')).toEqual([
      { participantId: 'kestrel', votes: 2, percent: 67 },
      { participantId: 'brume', votes: 1, percent: 33 },
    ]);
  });

  it('ne renvoie rien sans pronostic', () => {
    expect(crowdSplit([], 'm1')).toEqual([]);
  });
});
