import type { PredictionResult } from './types.js';

export interface StandingRow {
  userId: string;
  /** Rang partagé en cas d'égalité parfaite (1, 2, 2, 4…). */
  rank: number;
  points: number;
  /** Nombre de bons vainqueurs. */
  correct: number;
  /** Nombre de scores exacts. */
  exact: number;
  /** Nombre de pronostics faux. */
  wrong: number;
}

/**
 * Classement des pronostiqueurs à partir des résultats du moteur.
 * Départage : points, puis scores exacts, puis bons vainqueurs.
 * `members` restreint le classement à un groupe d'amis (même calcul, moins de lignes).
 */
export function computeStandings(results: PredictionResult[], members?: string[]): StandingRow[] {
  const allowed = members ? new Set(members) : null;
  const rows = new Map<string, Omit<StandingRow, 'rank'>>();

  for (const memberId of members ?? []) {
    rows.set(memberId, { userId: memberId, points: 0, correct: 0, exact: 0, wrong: 0 });
  }

  for (const result of results) {
    if (allowed && !allowed.has(result.userId)) continue;
    const row = rows.get(result.userId) ?? {
      userId: result.userId,
      points: 0,
      correct: 0,
      exact: 0,
      wrong: 0,
    };
    row.points += result.points;
    for (const pick of result.picks) {
      if (pick.outcome === 'correct') row.correct += 1;
      if (pick.outcome === 'wrong') row.wrong += 1;
      if (pick.exact) row.exact += 1;
    }
    rows.set(result.userId, row);
  }

  return rankRows([...rows.values()]);
}

/**
 * Trie des lignes déjà additionnées et leur donne un rang (égalités partagées).
 * Sert aussi au classement général, qui additionne les classements des tournois.
 */
export function rankRows(rows: Omit<StandingRow, 'rank'>[]): StandingRow[] {
  const sorted = [...rows].sort(
    (a, b) =>
      b.points - a.points ||
      b.exact - a.exact ||
      b.correct - a.correct ||
      a.userId.localeCompare(b.userId),
  );

  const standings: StandingRow[] = [];
  for (const [index, row] of sorted.entries()) {
    const previous = standings[index - 1];
    const tied =
      previous !== undefined &&
      previous.points === row.points &&
      previous.exact === row.exact &&
      previous.correct === row.correct;
    standings.push({ ...row, rank: tied ? previous.rank : index + 1 });
  }
  return standings;
}
