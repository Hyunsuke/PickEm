// Classement d'une poule, d'une ronde suisse ou d'une FFA, avec départage.

import type { EngineMatch, PhaseSettings, StandingRow, Tiebreaker } from './types.js';

const isFfa = (match: EngineMatch) => match.slots.some((slot) => slot.placement != null);

/** Matchs pris en compte : terminés, joués ou exempts, pas les revanches annulées. */
const counted = (matches: EngineMatch[]) =>
  matches.filter((match) => match.status === 'finished' && !match.skipped);

/**
 * Classe les participants d'après les matchs terminés.
 * Points : barème victoire / nul / défaite, ou points de placement en FFA.
 * Une exemption compte comme une victoire sans manche jouée.
 * Départage dans l'ordre de `settings.tiebreakers`, puis par seed (toujours en dernier).
 */
export function computeStandings(
  matches: EngineMatch[],
  participantIds: string[],
  settings: PhaseSettings,
  seeds: Map<string, number>,
): StandingRow[] {
  const rows = new Map<string, StandingRow>(
    participantIds.map((participantId) => [
      participantId,
      {
        participantId,
        rank: 0,
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        points: 0,
        gamesWon: 0,
        gamesLost: 0,
        buchholz: 0,
      },
    ]),
  );
  const opponents = new Map<string, string[]>(participantIds.map((id) => [id, []]));
  const finished = counted(matches);

  for (const match of finished) {
    const present = match.slots.filter(
      (slot) => slot.participantId && rows.has(slot.participantId),
    );

    if (isFfa(match)) {
      for (const slot of present) {
        const row = rows.get(slot.participantId!)!;
        row.played++;
        row.points += settings.placementPoints[(slot.placement ?? 0) - 1] ?? 0;
        if (slot.placement === 1) row.wins++;
        else row.losses++;
      }
      continue;
    }

    if (present.length === 1 && match.bye) {
      const row = rows.get(present[0]!.participantId!)!;
      row.played++;
      row.wins++;
      row.points += settings.points.win;
      continue;
    }
    if (present.length !== 2) continue;

    const [a, b] = present as [(typeof present)[0], (typeof present)[0]];
    for (const [self, other] of [
      [a, b],
      [b, a],
    ] as const) {
      const row = rows.get(self.participantId!)!;
      row.played++;
      row.gamesWon += self.score ?? 0;
      row.gamesLost += other.score ?? 0;
      opponents.get(self.participantId!)!.push(other.participantId!);
      if (match.winnerId === null) {
        row.draws++;
        row.points += settings.points.draw;
      } else if (match.winnerId === self.participantId) {
        row.wins++;
        row.points += settings.points.win;
      } else {
        row.losses++;
        row.points += settings.points.loss;
      }
    }
  }

  for (const row of rows.values()) {
    row.buchholz = opponents
      .get(row.participantId)!
      .reduce((sum, id) => sum + (rows.get(id)?.points ?? 0), 0);
  }

  // Points marqués uniquement contre les autres membres du groupe à égalité.
  const headToHead = (group: string[]) => {
    const inGroup = new Set(group);
    const points = new Map(group.map((id) => [id, 0]));
    for (const match of finished) {
      const ids = match.slots.map((slot) => slot.participantId);
      if (ids.length !== 2 || !ids.every((id) => id && inGroup.has(id))) continue;
      for (const id of ids as string[]) {
        if (match.winnerId === null) points.set(id, points.get(id)! + settings.points.draw);
        else if (match.winnerId === id) points.set(id, points.get(id)! + settings.points.win);
        else points.set(id, points.get(id)! + settings.points.loss);
      }
    }
    return points;
  };

  const keyFor = (tiebreaker: Tiebreaker, group: string[]): Map<string, number> => {
    if (tiebreaker === 'head_to_head') return headToHead(group);
    return new Map(
      group.map((id) => {
        const row = rows.get(id)!;
        const value = {
          game_difference: row.gamesWon - row.gamesLost,
          games_won: row.gamesWon,
          buchholz: row.buchholz,
          seed: -(seeds.get(id) ?? Infinity),
        }[tiebreaker];
        return [id, value];
      }),
    );
  };

  // Départage récursif : on sépare le groupe à égalité selon le premier critère, puis on
  // départage chaque sous-groupe encore à égalité avec les critères suivants.
  const rank = (group: string[], tiebreakers: Tiebreaker[]): string[] => {
    if (group.length <= 1) return group;
    const [first, ...rest] = tiebreakers;
    if (!first) {
      return [...group].sort((a, b) => (seeds.get(a) ?? Infinity) - (seeds.get(b) ?? Infinity));
    }
    const keys = keyFor(first, group);
    const values = [...new Set(group.map((id) => keys.get(id)!))].sort((a, b) => b - a);
    return values.flatMap((value) =>
      rank(
        group.filter((id) => keys.get(id) === value),
        rest,
      ),
    );
  };

  // Critère principal : les points. Puis les départages choisis (le seed reste le dernier recours).
  const tiebreakers = settings.tiebreakers.filter((t) => t !== 'seed');
  const byPoints = [...new Set(participantIds.map((id) => rows.get(id)!.points))].sort(
    (a, b) => b - a,
  );
  const ordered = byPoints.flatMap((points) =>
    rank(
      participantIds.filter((id) => rows.get(id)!.points === points),
      tiebreakers,
    ),
  );
  return ordered.map((id, index) => ({ ...rows.get(id)!, rank: index + 1 }));
}
