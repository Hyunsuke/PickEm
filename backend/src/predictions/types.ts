// Données manipulées par le moteur de points.
// Les matchs ont la même forme que les documents Firestore `tournaments/{id}/matches/{matchId}` :
// un match interne et un match importé (start.gg…) se traitent exactement de la même façon.

export type MatchStatus = 'upcoming' | 'ongoing' | 'finished';

export type PhaseFormat =
  'single_elimination' | 'double_elimination' | 'round_robin' | 'swiss' | 'ffa' | 'other';

/** Ce que le moteur lit d'un match. */
export interface MatchResult {
  id: string;
  phaseId: string;
  /** Numéro du tour. Négatif = tableau des perdants (double élimination). */
  round: number;
  status: MatchStatus;
  /** Heure de début prévue : le pronostic se verrouille à cette heure. */
  startAt: Date | null;
  /** Un emplacement par participant : 2 en duel, plus en FFA. */
  slots: { participantId: string | null; score: number | null }[];
  /** null sur un match terminé = match nul. */
  winnerId: string | null;
  /** Forfait ou disqualification. */
  forfeit: boolean;
}

/** Score exact pronostiqué, vu du vainqueur : 3-1 = { winner: 3, loser: 1 }. */
export interface ExactScore {
  winner: number;
  loser: number;
}

/** Mode « match par match » : un vainqueur, et éventuellement un score exact. */
export interface MatchPrediction {
  id: string;
  userId: string;
  kind: 'match';
  matchId: string;
  winnerId: string;
  score: ExactScore | null;
}

/** Mode « arbre complet » : un vainqueur pronostiqué pour chaque match de la phase, avant son début. */
export interface BracketPrediction {
  id: string;
  userId: string;
  kind: 'bracket';
  phaseId: string;
  /** matchId → participant pronostiqué vainqueur. */
  picks: Record<string, string>;
}

export type Prediction = MatchPrediction | BracketPrediction;

/** Barème configurable par l'administrateur (par tournoi ou par phase). */
export interface ScoringRules {
  /** Points pour le bon vainqueur, en mode match par match. */
  winnerPoints: number;
  /** Bonus quand le score exact est juste (en plus de winnerPoints). */
  exactScoreBonus: number;
  /** Points pour chaque bon vainqueur, en mode arbre complet. */
  bracketPoints: number;
  /**
   * Points croissants dans l'arbre : multiplicateur appliqué à chaque nouveau tour
   * d'une phase à élimination. 1 = mêmes points à tous les tours, 2 = points doublés à chaque tour.
   */
  roundGrowth: number;
}

/**
 * - pending : match pas encore terminé
 * - correct / wrong : pronostic juste ou faux
 * - void : pronostic annulé (forfait, match supprimé), ni gagné ni perdu
 */
export type Outcome = 'pending' | 'correct' | 'wrong' | 'void';

/** Résultat d'un pronostic sur un match. */
export interface PickResult {
  matchId: string;
  outcome: Outcome;
  points: number;
  /** Score exact juste. */
  exact: boolean;
}

/** Résultat d'un pronostic complet (1 pick en mode match, un pick par match en mode arbre). */
export interface PredictionResult {
  predictionId: string;
  userId: string;
  points: number;
  picks: PickResult[];
}
