// Point d'entrée du moteur : génération des étapes d'un tournoi.

import { generateDoubleElimination, generateSingleElimination } from './elimination.js';
import { generateFfa, generateRoundRobin, generateSwissFirstRound } from './groups.js';
import { assignSeeds } from './seeding.js';
import type { EngineMatch, EnginePhase, Entrant } from './types.js';

export * from './types.js';
export { computeStandings } from './standings.js';
export { bracketSize, seedOrder, assignSeeds } from './seeding.js';

/** Crée tous les matchs d'une étape (pour la suisse : seulement la première ronde). */
export function generatePhase(phase: EnginePhase, entrants: Entrant[]): EngineMatch[] {
  switch (phase.format) {
    case 'single_elimination':
      return generateSingleElimination(phase.id, entrants, phase.settings);
    case 'double_elimination':
      return generateDoubleElimination(phase.id, entrants, phase.settings);
    case 'round_robin':
      return generateRoundRobin(phase.id, entrants, phase.settings);
    case 'swiss':
      return generateSwissFirstRound(phase.id, entrants, phase.settings);
    case 'ffa':
      return generateFfa(phase.id, entrants, phase.settings);
  }
}

/** Participants de la première étape, avec leurs seeds (manuels ou tirés au sort). */
export function directEntrants(
  phase: EnginePhase,
  participants: { id: string; seed: number | null }[],
): Entrant[] {
  return assignSeeds(participants, phase.settings.seeding, phase.id).map(({ id, seed }) => ({
    seed,
    participantId: id,
    source: null,
  }));
}
