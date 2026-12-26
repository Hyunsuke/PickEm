// Range les matchs pour la vue en liste : phase → poule → tour.
import type { Match, Phase } from './types';

interface RoundGroup {
  round: number;
  name: string;
  matches: Match[];
}

interface PoolGroup {
  pool: string | null;
  rounds: RoundGroup[];
}

interface PhaseGroup {
  phase: Phase;
  pools: PoolGroup[];
}

// Tableau des gagnants (tours positifs) d'abord, puis tableau des perdants (tours négatifs).
function compareRounds(a: number, b: number) {
  if (a > 0 !== b > 0) return a > 0 ? -1 : 1;
  return Math.abs(a) - Math.abs(b);
}

export function groupMatches(phases: Phase[], matches: Match[]): PhaseGroup[] {
  return [...phases]
    .sort((a, b) => a.order - b.order)
    .map((phase) => {
      const phaseMatches = matches.filter((match) => match.phaseId === phase.id);
      const pools = [...new Set(phaseMatches.map((match) => match.group))].sort((a, b) =>
        String(a).localeCompare(String(b), 'fr', { numeric: true }),
      );

      return {
        phase,
        pools: pools.map((pool) => {
          const poolMatches = phaseMatches.filter((match) => match.group === pool);
          const rounds = [...new Set(poolMatches.map((match) => match.round))].sort(compareRounds);
          return {
            pool,
            rounds: rounds.map((round) => {
              const roundMatches = poolMatches.filter((match) => match.round === round);
              return { round, name: roundMatches[0]?.roundName ?? '', matches: roundMatches };
            }),
          };
        }),
      };
    });
}
