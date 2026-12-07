import { describe, it, expect } from 'vitest';
import { groupMatches } from './matches';
import type { Match, Phase } from './types';

const phase = (id: string, order: number): Phase => ({ id, name: id, order, format: 'other' });
const match = (id: string, phaseId: string, group: string, round: number): Match => ({
  id,
  phaseId,
  group,
  round,
  roundName: `Tour ${round}`,
  status: 'finished',
  winnerId: null,
  forfeit: false,
  slots: [],
});

describe('groupMatches', () => {
  it('range par phase (dans l’ordre), puis poule, puis tour', () => {
    const result = groupMatches(
      [phase('finale', 2), phase('poules', 1)],
      [
        match('a', 'poules', '2', 1),
        match('b', 'poules', '1', 2),
        match('c', 'poules', '1', 1),
        match('d', 'finale', '1', 1),
      ],
    );

    expect(result.map((p) => p.phase.id)).toEqual(['poules', 'finale']);
    expect(result[0]!.pools.map((p) => p.pool)).toEqual(['1', '2']);
    expect(result[0]!.pools[0]!.rounds.map((r) => r.matches[0]!.id)).toEqual(['c', 'b']);
  });

  it('met le tableau des gagnants avant celui des perdants', () => {
    const result = groupMatches(
      [phase('arbre', 1)],
      [match('l1', 'arbre', '1', -1), match('w2', 'arbre', '1', 2), match('w1', 'arbre', '1', 1)],
    );

    expect(result[0]!.pools[0]!.rounds.map((r) => r.round)).toEqual([1, 2, -1]);
  });

  it('trie les poules numériquement (2 avant 10)', () => {
    const result = groupMatches(
      [phase('p', 1)],
      [match('x', 'p', '10', 1), match('y', 'p', '2', 1)],
    );

    expect(result[0]!.pools.map((p) => p.pool)).toEqual(['2', '10']);
  });
});
