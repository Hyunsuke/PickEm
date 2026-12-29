// Mode de pronostic choisi par l'admin, pour tout le tournoi ou pour une phase en particulier.

import type { PhaseFormat } from './types.js';

/** match : match par match ; bracket : arbre complet ; both : les deux. */
export type PredictionMode = 'match' | 'bracket' | 'both';

/** Champ `predictions` du tournoi. Une phase absente de `phases` suit le mode du tournoi. */
export interface PredictionModes {
  mode: PredictionMode;
  phases: Record<string, PredictionMode>;
}

export const isElimination = (format: PhaseFormat | string) =>
  format === 'single_elimination' || format === 'double_elimination';

/** Mode appliqué à une phase. Sans arbre (poules, suisse, FFA), c'est toujours match par match. */
export function modeOf(
  modes: Partial<PredictionModes> | null | undefined,
  phase: { id: string; format: PhaseFormat | string },
): PredictionMode {
  if (!isElimination(phase.format)) return 'match';
  return modes?.phases?.[phase.id] ?? modes?.mode ?? 'match';
}
