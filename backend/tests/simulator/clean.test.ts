import { beforeEach, describe, expect, it } from 'vitest';
import { store } from '../helpers/api.js';
import { cleanSimulation } from '../../src/simulator/clean.js';

beforeEach(() => store.docs.clear());

const tournament = (id: string, name: string, status = 'finished', source = 'internal') => {
  store.docs.set(`tournaments/${id}`, { name, status, source });
  store.docs.set(`tournaments/${id}/matches/m1`, { round: 1 });
  store.docs.set(`predictions/${id}_u_m1`, { tournamentId: id, userId: 'u' });
  store.docs.set(`pickemAnswers/${id}_q_u`, { tournamentId: id, userId: 'u' });
};

describe('simulate:clean', () => {
  it('supprime les tournois de test et leurs données, garde les vrais tournois et la démo terminée', async () => {
    tournament('sim', '[Simulation] Élimination simple — 8 joueurs');
    tournament('load', '[Test de charge] 500 spectateurs', 'upcoming');
    tournament('broken', '[Démo] Ronde suisse — Arène Fictive', 'ongoing');
    tournament('demo', '[Démo] FFA — Arène Fictive');
    tournament('real', 'LAN de Noël');
    tournament('startgg-1', '[Simulation] nom trompeur', 'finished', 'startgg');
    store.docs.set('auditLog/a1', { action: 'score_correction', tournamentId: 'sim' });

    const { removed } = await cleanSimulation();

    expect(removed.sort()).toEqual([
      '[Démo] Ronde suisse — Arène Fictive',
      '[Simulation] Élimination simple — 8 joueurs',
      '[Test de charge] 500 spectateurs',
    ]);
    const keys = [...store.docs.keys()];
    expect(keys.some((k) => k.includes('sim') && !k.startsWith('auditLog'))).toBe(false);
    expect(keys).toContain('tournaments/demo');
    expect(keys).toContain('predictions/real_u_m1');
    expect(keys).toContain('tournaments/startgg-1');
    expect(keys).toContain('auditLog/a1'); // l'historique est gardé
  });

  it('--demo supprime aussi les tournois de démo terminés', async () => {
    tournament('demo', '[Démo] FFA — Arène Fictive');
    expect((await cleanSimulation({ demo: true })).removed).toEqual(['[Démo] FFA — Arène Fictive']);
  });
});
