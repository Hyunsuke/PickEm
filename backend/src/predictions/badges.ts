// Badges et titres des pronostiqueurs (fonctions pures). Ils sont attribués à la fin d'un tournoi
// et recalculés en entier si un score est corrigé : un badge peut donc être retiré.
// Libellés affichés : frontend/src/lib/badges.ts.

import type { StandingRow } from './standings.js';
import type { Outcome } from './types.js';

/** Du plus prestigieux au moins prestigieux : le premier obtenu sert de titre. */
export const BADGES = [
  'perfect_bracket', // arbre complet sans aucune erreur
  'best', // meilleur pronostiqueur du tournoi
  'streak_10', // 10 bons pronostics d'affilée
  'podium', // 2e ou 3e du tournoi
  'streak_5', // 5 bons pronostics d'affilée
  'sharpshooter', // 3 scores exacts dans le même tournoi
] as const;
export type BadgeId = (typeof BADGES)[number];

/** En dessous, être premier ne récompense rien. */
export const MIN_PLAYERS = 3;

/** Plus longue série de bons pronostics. Un match annulé (forfait) ne casse pas la série. */
export function bestStreak(outcomes: Outcome[]): number {
  let best = 0;
  let current = 0;
  for (const outcome of outcomes) {
    if (outcome === 'correct') best = Math.max(best, ++current);
    else if (outcome === 'wrong') current = 0;
  }
  return best;
}

export function awardBadges(input: {
  rows: StandingRow[];
  /** userId → résultats de ses pronostics, dans l'ordre des matchs. */
  outcomes: Map<string, Outcome[]>;
  perfectBrackets: Set<string>;
}): Record<string, BadgeId[]> {
  const awards: Record<string, BadgeId[]> = {};
  for (const row of input.rows) {
    const streak = bestStreak(input.outcomes.get(row.userId) ?? []);
    const ranked = input.rows.length >= MIN_PLAYERS && row.points > 0;
    const earned: Record<BadgeId, boolean> = {
      perfect_bracket: input.perfectBrackets.has(row.userId),
      best: ranked && row.rank === 1,
      streak_10: streak >= 10,
      podium: ranked && (row.rank === 2 || row.rank === 3),
      streak_5: streak >= 5 && streak < 10,
      sharpshooter: row.exact >= 3,
    };
    const list = BADGES.filter((badge) => earned[badge]);
    if (list.length > 0) awards[row.userId] = list;
  }
  return awards;
}
