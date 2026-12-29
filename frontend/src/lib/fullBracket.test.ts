import { describe, expect, it } from 'vitest';
import { bracketOpen, modeOf, stepsByRound, walkBracket } from './fullBracket';
import type { Match, Phase } from './types';

const match = (id: string, round: number, slots: Match['slots'], more: Partial<Match> = {}) =>
  ({
    id,
    phaseId: 'p',
    group: null,
    round,
    roundName: round === 2 ? 'Finale' : 'Demi-finales',
    position: 0,
    status: 'upcoming',
    winnerId: null,
    forfeit: false,
    slots,
    ...more,
  }) as Match;
const player = (participantId: string | null) => ({ participantId, score: null, source: null });
const winnerOf = (matchId: string) => ({
  participantId: null,
  score: null,
  source: { type: 'winner' as const, matchId },
});
const bracket = [
  match('m1', 1, [player('a'), player('b')]),
  match('m2', 1, [player('c'), player('d')], { position: 1 }),
  match('m3', 2, [winnerOf('m1'), winnerOf('m2')]),
];

describe('walkBracket', () => {
  it('remplit la finale avec les vainqueurs choisis', () => {
    expect(walkBracket(bracket, { m1: 'a' })[2]).toMatchObject({ toPick: false });
    expect(walkBracket(bracket, { m1: 'a', m2: 'd' })[2]).toMatchObject({
      slots: ['a', 'd'],
      toPick: true,
    });
  });

  it('changer une demi-finale efface une finale devenue impossible', () => {
    const picks = { m1: 'b', m2: 'd', m3: 'a' };
    expect(walkBracket(bracket, picks)[2]!.winnerId).toBeUndefined();
  });
});

it('tours dans l’ordre de remplissage : haut, perdants, grande finale', () => {
  const rounds = [
    match('gf', 3, [], { roundName: 'Grande finale' }),
    match('l1', -1, [], { roundName: 'Bas – Tour 1' }),
    match('l2', -2, [], { roundName: 'Bas – Finale' }),
    match('w1', 1, [], { roundName: 'Haut – Demi-finales' }),
  ];
  expect(stepsByRound(walkBracket(rounds, {})).map((r) => r.name)).toEqual([
    'Haut – Demi-finales',
    'Bas – Tour 1',
    'Bas – Finale',
    'Grande finale',
  ]);
});

it('ouvert tant qu’aucun match n’a commencé et que les qualifiés sont connus', () => {
  expect(bracketOpen(bracket, 0)).toBe(true);
  expect(bracketOpen([{ ...bracket[0]!, status: 'ongoing' }, bracket[1]!], 0)).toBe(false);
  expect(bracketOpen([{ ...bracket[0]!, startAt: { toMillis: () => 5 } as never }], 6)).toBe(false);
  const qualified = { participantId: null, score: null, source: { type: 'qualified' as const } };
  expect(bracketOpen([match('m', 1, [qualified, player('b')])], 0)).toBe(false);
});

it('mode : celui de la phase, sinon du tournoi, et jamais d’arbre pour des poules', () => {
  const phase = (id: string, format: string) => ({ id, format }) as Phase;
  const tournament = { predictions: { mode: 'both' as const, phases: { p1: 'bracket' as const } } };
  expect(modeOf(tournament, phase('p1', 'single_elimination'))).toBe('bracket');
  expect(modeOf(tournament, phase('p2', 'double_elimination'))).toBe('both');
  expect(modeOf(tournament, phase('p3', 'round_robin'))).toBe('match');
  expect(modeOf({}, phase('p1', 'single_elimination'))).toBe('match');
});
