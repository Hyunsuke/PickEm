// Groupes privés entre amis : forme du document et classement d'un groupe.
import { BADGES, type BadgeId } from './badges.ts';
import type { LeaderRow, Standings } from './predictions.ts';

/** groups/{id}, lisible par ses membres. */
export interface Group {
  id: string;
  name: string;
  ownerId: string;
  memberIds: string[];
  members: { userId: string; name: string }[];
}

/** « saison 2026-2027 » → document du classement ; 'general' sinon. */
export const boardId = (season: string) => (season ? `season_${season}` : 'general');

/**
 * Classement d'un groupe, tiré des totaux d'un tournoi, d'une saison ou du général : même tri et
 * mêmes égalités que l'API (rankRows). Un membre sans pronostic apparaît avec 0 point.
 */
export function groupRows(group: Group, standings: Standings | null): LeaderRow[] {
  const rows = group.members
    .map(({ userId, name }) => ({
      userId,
      name,
      ...(standings?.totals?.[userId] ?? { points: 0, correct: 0, exact: 0, wrong: 0 }),
      title: titleFrom(standings, userId),
    }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.exact - a.exact ||
        b.correct - a.correct ||
        a.name.localeCompare(b.name),
    );
  const ranked: LeaderRow[] = [];
  for (const [index, row] of rows.entries()) {
    const previous = ranked[index - 1];
    const tied =
      previous &&
      previous.points === row.points &&
      previous.exact === row.exact &&
      previous.correct === row.correct;
    ranked.push({ ...row, rank: tied ? previous.rank : index + 1 });
  }
  return ranked;
}

/** Titre d'un membre, quand le classement contient les badges (général et saisons). */
function titleFrom(standings: Standings | null, userId: string): BadgeId | null {
  const counts = standings?.badges?.[userId];
  if (!counts || Array.isArray(counts)) return null;
  return BADGES.find((badge) => counts[badge.id])?.id ?? null;
}
