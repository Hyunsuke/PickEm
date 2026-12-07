// Outils pour tester le moteur : créer des participants et des étapes.

import {
  DEFAULT_SETTINGS,
  directEntrants,
  generatePhase,
  type EngineFormat,
  type EnginePhase,
  type PhaseSettings,
} from '../../src/tournaments/engine/index.js';

/** p1…pn, seed = numéro (p1 est le meilleur). */
export const players = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, seed: i + 1, disqualified: false }));

export const phase = (
  format: EngineFormat,
  settings: Partial<PhaseSettings> = {},
  id = 'ph1',
  order = 1,
): EnginePhase => ({
  id,
  name: id,
  order,
  format,
  settings: { ...DEFAULT_SETTINGS, seeding: 'manual', ...settings },
  qualification: null,
});

export const generate = (p: EnginePhase, participants: EngineParticipant[]) =>
  generatePhase(p, directEntrants(p, participants));
