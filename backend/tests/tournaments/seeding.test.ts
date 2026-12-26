import { describe, expect, it } from 'vitest';
import { assignSeeds, bracketSize, seedOrder } from '../../src/tournaments/engine/seeding.js';

const players = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, seed: null }));

describe('seeding', () => {
  it('place les seeds pour que les meilleurs se croisent le plus tard possible', () => {
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
    expect(seedOrder(4)).toEqual([1, 4, 2, 3]);
  });

  it('seeding manuel : par seed saisi, puis par ordre d’inscription', () => {
    const seeds = assignSeeds(
      [
        { id: 'a', seed: null },
        { id: 'b', seed: 2 },
        { id: 'c', seed: 1 },
      ],
      'manual',
      'x',
    );
    expect(seeds).toEqual([
      { id: 'c', seed: 1 },
      { id: 'b', seed: 2 },
      { id: 'a', seed: 3 },
    ]);
  });

  it('seeding automatique : tirage reproductible avec la même clé', () => {
    const list = players(8);
    expect(assignSeeds(list, 'auto', 'phase-1')).toEqual(assignSeeds(list, 'auto', 'phase-1'));
    expect(assignSeeds(list, 'auto', 'phase-1').map((s) => s.id)).not.toEqual(
      assignSeeds(list, 'auto', 'phase-2').map((s) => s.id),
    );
  });

  it('taille de l’arbre : puissance de 2 supérieure', () => {
    expect([2, 3, 5, 8, 9].map(bracketSize)).toEqual([2, 4, 8, 8, 16]);
  });
});
