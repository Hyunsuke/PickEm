// Pronostics côté web : forme des documents Firestore et textes affichés.
// Référence : docs/technique/modele-donnees.md (pronostics, répartition, classements).
import type { BadgeCounts, BadgeId } from './badges.ts';
import type { Match } from './types';

export type Outcome = 'pending' | 'correct' | 'wrong' | 'void';

export interface MyPrediction {
  matchId: string;
  winnerId: string;
  score: { winner: number; loser: number } | null;
  outcome: Outcome;
  points: number;
  exact: boolean;
}

/** tournaments/{id}/crowd/{matchId} */
export interface Crowd {
  total: number;
  shares: { participantId: string; votes: number; percent: number }[];
}

/** Ligne de classement des pronostiqueurs (tournoi ou général). */
export interface LeaderRow {
  userId: string;
  name: string;
  rank: number;
  points: number;
  correct: number;
  exact: number;
  wrong: number;
  title?: BadgeId | null;
}

/** tournaments/{id}/live/standings, leaderboard/general et leaderboard/season_{saison} */
export interface Standings {
  rows: LeaderRow[];
  players: number;
  totals?: Record<string, Pick<LeaderRow, 'points' | 'correct' | 'exact' | 'wrong'>>;
  /** Général et saisons : nombre de fois où chaque badge a été obtenu. */
  badges?: Record<string, BadgeCounts | BadgeId[]>;
  /** Général seulement : saisons qui ont un classement, de la plus récente à la plus ancienne. */
  seasons?: string[];
}

/**
 * Match ouvert aux pronostics (indication d'affichage : le serveur vérifie avec son horloge).
 * `now` en millisecondes.
 */
export const isOpen = (match: Match, now: number) =>
  match.status === 'upcoming' &&
  !match.bye &&
  !match.skipped &&
  !match.bracketOnly &&
  match.slots.every((slot) => slot.participantId) &&
  (!match.startAt || match.startAt.toMillis() > now);

/** Scores exacts possibles vus du vainqueur, ex. BO3 → [2-0, 2-1]. Vide si inconnu ou FFA. */
export function exactScores(match: Match) {
  if (match.slots.length !== 2 || !match.bestOf || match.bestOf < 2) return [];
  const toWin = Math.ceil(match.bestOf / 2);
  return Array.from({ length: toWin }, (_, loser) => ({ winner: toWin, loser }));
}

/** Répartition en une phrase : « 67 % Alpha · 33 % Beta (3 pronostics) ». */
export function crowdText(crowd: Crowd | undefined, nameOf: (id: string) => string) {
  if (!crowd || crowd.total === 0) return 'Aucun pronostic pour le moment';
  const shares = crowd.shares.map((s) => `${s.percent} % ${nameOf(s.participantId)}`).join(' · ');
  return `${shares} (${crowd.total} pronostic${crowd.total > 1 ? 's' : ''})`;
}

/** Résultat d'un pronostic, en toutes lettres (jamais seulement par une couleur). */
export function predictionOutcomeText(p: Pick<MyPrediction, 'outcome' | 'points' | 'exact'>) {
  if (p.outcome === 'correct')
    return `✓ Bon pronostic${p.exact ? ', score exact' : ''} : +${p.points} points`;
  if (p.outcome === 'wrong') return '✗ Pronostic faux : 0 point';
  if (p.outcome === 'void') return 'Match annulé (forfait) : pronostic sans effet';
  return 'En attente du résultat';
}

/**
 * Score exact à envoyer, au format « 2-1 » ('' = pas de score exact) : celui choisi dans la
 * liste, sinon celui déjà enregistré. Changer seulement le vainqueur ne l'efface donc pas.
 */
export function exactScoreToSend(
  chosen: string | undefined,
  saved: MyPrediction['score'] | undefined,
): string {
  if (chosen !== undefined) return chosen;
  return saved ? `${saved.winner}-${saved.loser}` : '';
}
