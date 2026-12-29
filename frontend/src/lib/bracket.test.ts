import { describe, expect, it } from 'vitest';
import {
  bracketSections,
  describeInBracket,
  describeMatch,
  linkOf,
  matchNumbers,
  slotName,
} from './bracket';
import type { Match, Phase } from './types';

const match = (overrides: Partial<Match>): Match => ({
  id: 'm',
  phaseId: 'p',
  group: null,
  round: 1,
  roundName: 'Tour 1',
  status: 'upcoming',
  winnerId: null,
  forfeit: false,
  slots: [
    { participantId: 'a', score: null },
    { participantId: 'b', score: null },
  ],
  ...overrides,
});

const names: Record<string, string> = { a: 'Alpha', b: 'Beta', c: 'Gamma' };
const nameOf = (id: string | null) => (id ? names[id]! : 'À déterminer');

describe('describeMatch', () => {
  it('écrit le résultat en toutes lettres', () => {
    const m = match({
      status: 'finished',
      winnerId: 'a',
      slots: [
        { participantId: 'a', score: 2 },
        { participantId: 'b', score: 1 },
      ],
    });
    expect(describeMatch(m, nameOf)).toBe('Alpha 2 – 1 Beta, vainqueur : Alpha');
  });

  it('match à venir, place pas encore connue', () => {
    const m = match({
      slots: [
        { participantId: 'a', score: null },
        { participantId: null, score: null },
      ],
    });
    expect(describeMatch(m, nameOf)).toBe('Alpha contre À déterminer');
  });

  it('exempt, forfait, litige et FFA', () => {
    expect(describeMatch(match({ bye: true, status: 'finished', winnerId: 'a' }), nameOf)).toBe(
      'Alpha qualifié d’office (exempt)',
    );
    expect(describeMatch(match({ status: 'finished', winnerId: 'b', forfeit: true }), nameOf)).toBe(
      'Alpha contre Beta, vainqueur : Beta, par forfait',
    );
    expect(
      describeMatch(
        match({
          dispute: { status: 'open', reason: '', evidenceUrl: null, openedBy: 'x', decision: null },
        }),
        nameOf,
      ),
    ).toBe('Alpha contre Beta, litige en cours');
    const ffa = match({
      status: 'finished',
      winnerId: 'c',
      slots: [
        { participantId: 'a', score: 5, placement: 2 },
        { participantId: 'b', score: 3, placement: 3 },
        { participantId: 'c', score: 10, placement: 1 },
      ],
    });
    expect(describeMatch(ffa, nameOf)).toBe('1. Gamma, 2. Alpha, 3. Beta, vainqueur : Gamma');
  });
});

describe('bracketSections', () => {
  const phase = (format: string): Phase => ({ id: 'p', name: 'Arbre', order: 1, format });

  it('double élimination : haut, bas (dans l’ordre de jeu), grande finale sans revanche inutile', () => {
    const matches = [
      match({ id: 'w1', round: 1, roundName: 'Haut – Demi-finales' }),
      match({ id: 'w2', round: 2, roundName: 'Haut – Finale' }),
      match({ id: 'l1', round: -1, roundName: 'Bas – Tour 1' }),
      match({ id: 'l2', round: -2, roundName: 'Bas – Finale' }),
      match({ id: 'gf1', round: 3, roundName: 'Grande finale' }),
      match({ id: 'gf2', round: 4, roundName: 'Grande finale – revanche', skipped: true }),
    ];
    const sections = bracketSections(phase('double_elimination'), matches);
    expect(sections.map((s) => [s.title, s.rounds.map((r) => r.round)])).toEqual([
      ['Tableau principal', [1, 2]],
      ['Tableau des perdants', [-1, -2]],
      ['Grande finale', [3]],
    ]);
  });

  it('élimination simple : une seule section, matchs rangés par position', () => {
    const sections = bracketSections(phase('single_elimination'), [
      match({ id: 'b', position: 1 }),
      match({ id: 'a', position: 0 }),
    ]);
    expect(sections[0]!.rounds[0]!.matches.map((m) => m.id)).toEqual(['a', 'b']);
  });
});

describe('arbre : liens entre les matchs', () => {
  const winnerOf = (matchId: string) => ({
    participantId: null,
    score: null,
    source: { type: 'winner' as const, matchId },
  });
  const semi = (id: string, position: number, overrides: Partial<Match> = {}) =>
    match({ id, position, roundName: 'Demi-finales', ...overrides });
  const first = semi('s1', 0, {
    status: 'finished',
    winnerId: 'a',
    slots: [
      { participantId: 'a', score: 2 },
      { participantId: 'b', score: 0 },
    ],
  });
  const final = match({
    id: 'f',
    round: 2,
    roundName: 'Finale',
    position: 0,
    slots: [{ ...winnerOf('s1'), participantId: 'a' }, winnerOf('s2')],
  });
  const matches = [first, semi('s2', 1), final];
  const phase = { id: 'p', name: 'Arbre', order: 1, format: 'single_elimination' } as Phase;
  const sections = bracketSections(phase, matches);
  const numbers = matchNumbers(sections);

  it('la phrase lue dit tout ce que montre le dessin, suite comprise', () => {
    expect(describeInBracket(first, matches, numbers, nameOf)).toBe(
      'Match 1 : Alpha 2 – 0 Beta, vainqueur : Alpha. Suite : match 3, Finale.',
    );
    expect(describeInBracket(final, matches, numbers, nameOf)).toBe(
      'Match 3 : Alpha contre Vainqueur du match 2.',
    );
  });

  it('place vide : son origine si elle est connue, sinon « À déterminer »', () => {
    expect(slotName(final.slots[1]!, numbers, nameOf)).toBe('Vainqueur du match 2');
    expect(slotName({ participantId: null, score: null }, numbers, nameOf)).toBe('À déterminer');
  });

  it('un trait n’est dessiné que si le lien est connu', () => {
    const [semis, finals] = sections[0]!.rounds;
    expect(linkOf(semis!, finals)).toBe('pair');
    expect(linkOf(finals!, undefined)).toBeNull();
    // Tournoi importé : la source des places n'est pas fournie.
    const imported = { ...finals!, matches: [match({ id: 'f', round: 2 })] };
    expect(linkOf(semis!, imported)).toBeNull();
  });
});
