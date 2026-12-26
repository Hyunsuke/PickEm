// Génération des arbres à élimination simple et double, avec exempts.
// Les emplacements des tours suivants pointent vers « vainqueur du match X » ou
// « perdant du match X » : progress.ts les remplit au fil des résultats.

import { bracketSize, seedOrder } from './seeding.js';
import {
  bestOfFor,
  type EngineMatch,
  type EngineSlot,
  type Entrant,
  type PhaseSettings,
  type SlotSource,
} from './types.js';

const newMatch = (
  phaseId: string,
  id: string,
  round: number,
  roundName: string,
  position: number,
  settings: PhaseSettings,
  slots: EngineSlot[],
): EngineMatch => ({
  id: `${phaseId}_${id}`,
  phaseId,
  group: null,
  round,
  roundName,
  position,
  bestOf: bestOfFor(settings, round),
  status: 'upcoming',
  slots,
  winnerId: null,
  forfeit: false,
  bye: false,
  skipped: false,
  resetOf: null,
  games: [],
});

const fromSource = (source: SlotSource): EngineSlot => ({
  participantId: null,
  score: null,
  source,
});

const fromEntrant = (entrant: Entrant | undefined): EngineSlot => ({
  participantId: entrant?.participantId ?? null,
  score: null,
  source: entrant?.source ?? null,
});

/** Nom d'un tour d'arbre selon le nombre de tours restants. */
export function eliminationRoundName(round: number, totalRounds: number) {
  const remaining = totalRounds - round;
  if (remaining === 0) return 'Finale';
  if (remaining === 1) return 'Demi-finales';
  if (remaining === 2) return 'Quarts de finale';
  if (remaining === 3) return 'Huitièmes de finale';
  return `Tour ${round}`;
}

/** Tableau principal : premier tour placé par seeds, puis vainqueur contre vainqueur. */
function winnersBracket(
  phaseId: string,
  entrants: Entrant[],
  settings: PhaseSettings,
  prefix: string,
  label: (round: number, total: number) => string,
) {
  const size = bracketSize(Math.max(entrants.length, 2));
  const totalRounds = Math.log2(size);
  const bySeed = new Map(entrants.map((entrant) => [entrant.seed, entrant]));
  const order = seedOrder(size);
  const rounds: EngineMatch[][] = [];

  const first: EngineMatch[] = [];
  for (let i = 0; i < size / 2; i++) {
    first.push(
      newMatch(phaseId, `${prefix}1_${i}`, 1, label(1, totalRounds), i, settings, [
        fromEntrant(bySeed.get(order[2 * i]!)),
        fromEntrant(bySeed.get(order[2 * i + 1]!)),
      ]),
    );
  }
  rounds.push(first);

  for (let round = 2; round <= totalRounds; round++) {
    const previous = rounds[round - 2]!;
    const current: EngineMatch[] = [];
    for (let i = 0; i < previous.length / 2; i++) {
      current.push(
        newMatch(phaseId, `${prefix}${round}_${i}`, round, label(round, totalRounds), i, settings, [
          fromSource({ type: 'winner', matchId: previous[2 * i]!.id }),
          fromSource({ type: 'winner', matchId: previous[2 * i + 1]!.id }),
        ]),
      );
    }
    rounds.push(current);
  }
  return rounds;
}

export function generateSingleElimination(
  phaseId: string,
  entrants: Entrant[],
  settings: PhaseSettings,
): EngineMatch[] {
  return winnersBracket(phaseId, entrants, settings, 'r', eliminationRoundName).flat();
}

/**
 * Double élimination. Tours positifs = tableau principal, négatifs = tableau des perdants
 * (même convention que start.gg), puis grande finale et revanche éventuelle.
 */
export function generateDoubleElimination(
  phaseId: string,
  entrants: Entrant[],
  settings: PhaseSettings,
): EngineMatch[] {
  const upper = winnersBracket(phaseId, entrants, settings, 'w', (round, total) => {
    return `Haut – ${eliminationRoundName(round, total)}`;
  });
  const k = upper.length;
  const lower: EngineMatch[][] = [];
  const lowerRounds = 2 * (k - 1);
  const lowerName = (round: number) =>
    round === lowerRounds ? 'Bas – Finale' : `Bas – Tour ${round}`;

  // Tour 1 du bas : les perdants du premier tour du haut s'affrontent.
  if (k >= 2) {
    const first: EngineMatch[] = [];
    for (let i = 0; i < upper[0]!.length / 2; i++) {
      first.push(
        newMatch(phaseId, `l1_${i}`, -1, lowerName(1), i, settings, [
          fromSource({ type: 'loser', matchId: upper[0]![2 * i]!.id }),
          fromSource({ type: 'loser', matchId: upper[0]![2 * i + 1]!.id }),
        ]),
      );
    }
    lower.push(first);
  }

  for (let j = 2; j <= k; j++) {
    // Tour pair : survivants du bas contre perdants du tour j du haut.
    // L'ordre des perdants est inversé un tour sur deux pour éviter de rejouer le même match.
    const dropRound = 2 * (j - 1);
    const survivors = lower.at(-1)!;
    const droppers = upper[j - 1]!;
    const drop: EngineMatch[] = [];
    for (let i = 0; i < survivors.length; i++) {
      const dropIndex = j % 2 === 0 ? droppers.length - 1 - i : i;
      drop.push(
        newMatch(phaseId, `l${dropRound}_${i}`, -dropRound, lowerName(dropRound), i, settings, [
          fromSource({ type: 'winner', matchId: survivors[i]!.id }),
          fromSource({ type: 'loser', matchId: droppers[dropIndex]!.id }),
        ]),
      );
    }
    lower.push(drop);

    // Tour impair : le bas se réduit de moitié (sauf après la dernière chute).
    if (j < k) {
      const round = dropRound + 1;
      const halving: EngineMatch[] = [];
      for (let i = 0; i < drop.length / 2; i++) {
        halving.push(
          newMatch(phaseId, `l${round}_${i}`, -round, lowerName(round), i, settings, [
            fromSource({ type: 'winner', matchId: drop[2 * i]!.id }),
            fromSource({ type: 'winner', matchId: drop[2 * i + 1]!.id }),
          ]),
        );
      }
      lower.push(halving);
    }
  }

  const upperFinal = upper.at(-1)![0]!;
  const lowerFinal = lower.at(-1)?.[0];
  const grandFinal = newMatch(phaseId, 'gf1', k + 1, 'Grande finale', 0, settings, [
    fromSource({ type: 'winner', matchId: upperFinal.id }),
    lowerFinal
      ? fromSource({ type: 'winner', matchId: lowerFinal.id })
      : fromSource({ type: 'loser', matchId: upperFinal.id }),
  ]);
  const matches = [...upper.flat(), ...lower.flat(), grandFinal];

  if (settings.grandFinalReset) {
    const reset = newMatch(phaseId, 'gf2', k + 2, 'Grande finale – revanche', 0, settings, [
      fromSource({ type: 'winner', matchId: grandFinal.id }),
      fromSource({ type: 'loser', matchId: grandFinal.id }),
    ]);
    reset.resetOf = grandFinal.id;
    matches.push(reset);
  }
  return matches;
}
