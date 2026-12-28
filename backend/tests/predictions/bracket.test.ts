import { describe, expect, it } from 'vitest';
import { walkBracket } from '../../src/predictions/bracket.js';
import {
  DEFAULT_SETTINGS,
  directEntrants,
  generatePhase,
} from '../../src/tournaments/engine/index.js';
import type { EnginePhase } from '../../src/tournaments/engine/index.js';

const phase = (format: EnginePhase['format']): EnginePhase => ({
  id: 'p',
  name: 'Arbre',
  order: 0,
  format,
  settings: { ...DEFAULT_SETTINGS, seeding: 'manual' },
  qualification: null,
});
/** Arbre de n joueurs p1…pn, seeds 1…n. */
const generate = (format: EnginePhase['format'], n: number) => {
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, seed: i + 1 }));
  return generatePhase(phase(format), directEntrants(phase(format), players));
};
/** Le mieux classé gagne toujours ; renvoie les choix d'un arbre complet. */
function favourites(matches: ReturnType<typeof generate>) {
  const picks: Record<string, string> = {};
  for (;;) {
    const open = walkBracket(matches, picks).filter((s) => s.toPick && !s.winnerId);
    if (open.length === 0) return picks;
    for (const { match, slots } of open) {
      picks[match.id] = [...(slots as string[])].sort(
        (a, b) => Number(a.slice(1)) - Number(b.slice(1)),
      )[0]!;
    }
  }
}

describe('walkBracket', () => {
  it('le vainqueur choisi apparaît au tour suivant', () => {
    const matches = generate('single_elimination', 4);
    const before = walkBracket(matches, {});
    expect(before.map((s) => s.toPick)).toEqual([true, true, false]);
    const [a, b] = before;
    const after = walkBracket(matches, { [a!.match.id]: 'p4', [b!.match.id]: 'p2' });
    expect(after[2]).toMatchObject({ slots: ['p4', 'p2'], toPick: true, winnerId: undefined });
  });

  it('un choix devenu impossible est ignoré', () => {
    const matches = generate('single_elimination', 4);
    const [a, b, final] = matches.map((m) => m.id) as [string, string, string];
    const steps = walkBracket(matches, { [a]: 'p1', [b]: 'p2', [final]: 'p4' });
    expect(steps[2]!.winnerId).toBeUndefined();
  });

  it('un exempt avance tout seul', () => {
    const picks = favourites(generate('single_elimination', 3));
    expect(Object.keys(picks)).toHaveLength(2); // 1 demi-finale jouée et la finale
  });

  it('double élimination : 2n − 2 choix, plus la revanche si le finaliste du bas gagne', () => {
    for (const n of [4, 5, 8]) {
      const matches = generate('double_elimination', n);
      const picks = favourites(matches);
      expect(Object.keys(picks)).toHaveLength(2 * n - 2);
      expect(picks.p_gf2).toBeUndefined();

      const upset = { ...picks, p_gf1: 'p2' }; // p2 remonte du tableau des perdants
      const reset = walkBracket(matches, upset).find((s) => s.match.id === 'p_gf2')!;
      expect(reset).toMatchObject({ toPick: true, slots: ['p2', 'p1'] });
    }
  });
});
