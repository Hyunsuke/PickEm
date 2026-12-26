// Point d'entrée du moteur : génération des étapes d'un tournoi.

import { generateDoubleElimination, generateSingleElimination } from './elimination.js';
import { generateFfa, generateRoundRobin, generateSwissFirstRound } from './groups.js';
import { assignSeeds } from './seeding.js';
import type { EngineMatch, EnginePhase, Entrant } from './types.js';

export * from './types.js';
export { resolveTournament, groupStandings, type EngineParticipant } from './progress.js';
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

/**
 * Qualifiés d'une étape précédente. Les places sont connues tout de suite (« 1er de la
 * poule A »), les noms seulement quand la poule est terminée.
 *
 * - 'cross' (2 qualifiés par poule, nombre de poules pair) : 1er de A contre 2e de B,
 *   1er de B contre 2e de A, 1er de C contre 2e de D…
 * - 'standard' : tous les 1ers, puis tous les 2es (en serpentin), etc.
 */
export function qualifiedEntrants(phase: EnginePhase, sourceMatches: EngineMatch[]): Entrant[] {
  const qualification = phase.qualification!;
  const groups = [...new Set(sourceMatches.map((match) => match.group))].sort((a, b) =>
    (a ?? '').localeCompare(b ?? ''),
  );
  const source = (group: string | null, rank: number) => ({
    type: 'qualified' as const,
    phaseId: qualification.fromPhaseId,
    group,
    rank,
  });
  const entrants: Entrant[] = [];

  if (
    qualification.pairing === 'cross' &&
    qualification.perGroup === 2 &&
    groups.length % 2 === 0
  ) {
    const total = groups.length * 2;
    groups.forEach((group, i) => {
      entrants.push({ seed: i + 1, participantId: null, source: source(group, 1) });
      const partner = i ^ 1; // A↔B, C↔D…
      entrants.push({
        seed: total + 1 - (partner + 1),
        participantId: null,
        source: source(group, 2),
      });
    });
    return entrants;
  }

  let seed = 1;
  for (let rank = 1; rank <= qualification.perGroup; rank++) {
    const order = rank % 2 === 1 ? groups : [...groups].reverse();
    for (const group of order)
      entrants.push({ seed: seed++, participantId: null, source: source(group, rank) });
  }
  return entrants;
}
