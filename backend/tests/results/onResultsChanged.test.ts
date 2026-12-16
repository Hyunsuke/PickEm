import { describe, expect, it, vi } from 'vitest';

// Chaque étape note son début et sa fin : on vérifie que deux chaînes ne se chevauchent pas.
const log: string[] = [];
const step = (name: string) => async (id: string) => {
  log.push(`début ${name} ${id}`);
  await new Promise((resolve) => setTimeout(resolve, 5));
  log.push(`fin ${name} ${id}`);
};
vi.mock('../../src/tournaments/store.js', () => ({ refreshTournament: step('arbre') }));
vi.mock('../../src/pickems/store.js', () => ({ resolvePickems: step('pickem') }));
vi.mock('../../src/predictions/store.js', () => ({ resolvePredictions: step('points') }));

const { onResultsChanged } = await import('../../src/results/onResultsChanged.js');

describe('onResultsChanged', () => {
  it('deux résultats simultanés sur un tournoi : la seconde chaîne attend la première', async () => {
    log.length = 0;
    await Promise.all([onResultsChanged('t1'), onResultsChanged('t1')]);
    const chain = ['arbre', 'pickem', 'points'].flatMap((s) => [`début ${s} t1`, `fin ${s} t1`]);
    expect(log).toEqual([...chain, ...chain]);
  });

  it('deux tournois différents restent en parallèle', async () => {
    log.length = 0;
    await Promise.all([onResultsChanged('a'), onResultsChanged('b')]);
    expect(log.slice(0, 2)).toEqual(['début arbre a', 'début arbre b']);
  });
});
