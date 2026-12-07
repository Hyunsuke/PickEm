import { describe, expect, it } from 'vitest';
import type { EngineMatch } from '../../src/tournaments/engine/index.js';
import { generate, phase, players } from './engineHelpers.js';

const ids = (match: EngineMatch) => match.slots.map((s) => s.participantId);

describe('élimination simple', () => {
  it('génère un arbre de 8 avec les bons tours', () => {
    const matches = generate(phase('single_elimination'), players(8));
    expect(matches).toHaveLength(7);
    expect(
      matches.filter((m) => m.round === 1).map((m) => m.slots.map((s) => s.participantId)),
    ).toEqual([
      ['p1', 'p8'],
      ['p4', 'p5'],
      ['p2', 'p7'],
      ['p3', 'p6'],
    ]);
    expect(matches.at(-1)!.roundName).toBe('Finale');
    expect(matches.find((m) => m.round === 2)!.roundName).toBe('Demi-finales');
  });

  it('BO différent par tour (finale en BO5)', () => {
    const matches = generate(
      phase('single_elimination', { bestOf: 3, bestOfByRound: { '3': 5 } }),
      players(8),
    );
    expect(matches.filter((m) => m.round === 1).every((m) => m.bestOf === 3)).toBe(true);
    expect(matches.at(-1)!.bestOf).toBe(5);
  });
});

describe('double élimination', () => {
  it('structure pour 8 : 7 en haut, 6 en bas, grande finale et revanche', () => {
    const matches = generate(phase('double_elimination'), players(8));
    expect(matches.filter((m) => m.round > 0 && m.round <= 3)).toHaveLength(7);
    expect(matches.filter((m) => m.round < 0)).toHaveLength(6);
    expect(matches.filter((m) => m.round === 4)).toHaveLength(1);
    expect(matches.find((m) => m.resetOf)).toBeDefined();
  });
});

describe('poules (round robin)', () => {
  it('chacun rencontre tous les autres une fois, un match par tour', () => {
    const matches = generate(phase('round_robin'), players(4));
    expect(matches).toHaveLength(6);
    for (const round of [1, 2, 3]) {
      const inRound = matches.filter((m) => m.round === round).flatMap(ids);
      expect(new Set(inRound).size).toBe(4);
    }
    const pairs = new Set(matches.map((m) => [...ids(m)].sort().join('-')));
    expect(pairs.size).toBe(6);
  });

  it('nombre impair : un participant au repos à chaque tour', () => {
    const matches = generate(phase('round_robin'), players(5));
    expect(matches).toHaveLength(10);
    expect(Math.max(...matches.map((m) => m.round))).toBe(5);
  });

  it('répartit les seeds en serpentin dans les poules', () => {
    const matches = generate(phase('round_robin', { groupCount: 2 }), players(8));
    const groupA = new Set(matches.filter((m) => m.group === 'A').flatMap(ids));
    expect([...groupA].sort()).toEqual(['p1', 'p4', 'p5', 'p8']);
  });
});

describe('ronde suisse', () => {
  it('ronde 1 : moitié haute contre moitié basse, exemption au dernier seed si impair', () => {
    const matches = generate(phase('swiss'), players(5));
    expect(matches.map(ids)).toEqual([
      ['p1', 'p3'],
      ['p2', 'p4'],
      ['p5', null],
    ]);
  });
});

describe('FFA', () => {
  it('groupes de taille fixe, mélangés d’une manche à l’autre', () => {
    const matches = generate(phase('ffa', { lobbySize: 4, ffaRounds: 2 }), players(8));
    expect(matches).toHaveLength(4);
    expect(matches.every((m) => m.slots.length === 4)).toBe(true);
    const round1 = matches.filter((m) => m.round === 1).map((m) => new Set(ids(m)));
    const round2 = matches.filter((m) => m.round === 2).map((m) => new Set(ids(m)));
    expect(round2.some((g2) => round1.some((g1) => [...g2].every((id) => g1.has(id))))).toBe(false);
  });
});
