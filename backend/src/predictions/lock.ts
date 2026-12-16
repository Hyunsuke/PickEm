import type { MatchResult } from './types.js';

type Lockable = Pick<MatchResult, 'status' | 'startAt'>;

/**
 * Un pronostic sur un match se ferme dès l'heure de début prévue, ou dès que le match a commencé
 * s'il démarre en avance. `now` vient toujours de l'horloge du serveur, jamais du client.
 */
export function isMatchLocked(match: Lockable, now: Date): boolean {
  if (match.status !== 'upcoming') return true;
  return match.startAt !== null && now.getTime() >= match.startAt.getTime();
}

/** L'arbre complet d'une phase se pronostique avant son premier match : il se ferme dès qu'un match l'est. */
export function isPhaseLocked(phaseMatches: Lockable[], now: Date): boolean {
  return phaseMatches.some((match) => isMatchLocked(match, now));
}

/** Heure de verrouillage d'une phase (début de son premier match), pour l'afficher et prévenir les spectateurs. */
export function phaseLockAt(phaseMatches: Lockable[]): Date | null {
  const times = phaseMatches.flatMap((match) => (match.startAt ? [match.startAt.getTime()] : []));
  return times.length > 0 ? new Date(Math.min(...times)) : null;
}
