import type { MatchResult, PhaseFormat, ScoringRules } from './types.js';

/** Barème appliqué quand l'administrateur n'en configure pas. */
export const DEFAULT_RULES: ScoringRules = {
  winnerPoints: 10,
  exactScoreBonus: 5,
  bracketPoints: 10,
  roundGrowth: 2,
};

const ELIMINATION_FORMATS: PhaseFormat[] = ['single_elimination', 'double_elimination'];

/**
 * Multiplicateur de points d'un match : 1 au premier tour, puis ×roundGrowth à chaque tour.
 * Seules les phases à élimination montent en points : en poules ou en ronde suisse,
 * le 5e tour ne vaut pas plus que le 1er.
 * En double élimination, le tour -2 du tableau des perdants compte comme un 2e tour.
 */
export function roundMultiplier(
  match: Pick<MatchResult, 'round'>,
  format: PhaseFormat | undefined,
  rules: ScoringRules,
): number {
  if (!format || !ELIMINATION_FORMATS.includes(format)) return 1;
  const depth = Math.max(1, Math.abs(match.round));
  return rules.roundGrowth ** (depth - 1);
}

/**
 * Vérifie un barème saisi par l'administrateur.
 * Renvoie la liste des erreurs, chacune liée à son champ avec la correction attendue (vide = valide).
 */
export function validateRules(
  rules: Partial<Record<keyof ScoringRules, unknown>>,
): { field: keyof ScoringRules; message: string }[] {
  const errors: { field: keyof ScoringRules; message: string }[] = [];
  const points: (keyof ScoringRules)[] = ['winnerPoints', 'exactScoreBonus', 'bracketPoints'];

  for (const field of points) {
    const value = rules[field];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 1000) {
      errors.push({ field, message: 'Saisir un nombre entier entre 0 et 1000, par exemple 10.' });
    }
  }

  const growth = rules.roundGrowth;
  if (typeof growth !== 'number' || !Number.isFinite(growth) || growth < 1 || growth > 4) {
    errors.push({
      field: 'roundGrowth',
      message: 'Saisir un multiplicateur entre 1 (points constants) et 4, par exemple 2.',
    });
  }

  return errors;
}
