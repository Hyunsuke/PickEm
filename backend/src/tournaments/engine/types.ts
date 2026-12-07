// Types du moteur de tournois internes (fonctions pures, sans Firestore).
// Forme stockée : voir docs/technique/modele-donnees.md et docs/technique/formats.md.

import type { ImportedGame, PhaseFormat, TournamentStatus } from '../../connectors/types.js';

/** Formats générables par le moteur ('other' n'existe que pour les imports). */
export type EngineFormat = Exclude<PhaseFormat, 'other'>;

/** Règles de départage, appliquées dans l'ordre choisi par l'admin. */
export type Tiebreaker = 'head_to_head' | 'game_difference' | 'games_won' | 'buchholz' | 'seed';

export interface PhaseSettings {
  /** Nombre de manches par défaut (1, 3, 5…). */
  bestOf: number;
  /** BO particulier pour certains tours, ex. { "3": 5 } = finale en BO5. Tour négatif = perdants. */
  bestOfByRound: Record<string, number>;
  /** Barème de points d'un match (poules, suisse). */
  points: { win: number; draw: number; loss: number };
  /** FFA : points selon la place (index 0 = 1er). */
  placementPoints: number[];
  tiebreakers: Tiebreaker[];
  /** 'auto' : tirage au sort reproductible ; 'manual' : seeds saisis par l'admin. */
  seeding: 'auto' | 'manual';
  /** Poules : nombre de poules. */
  groupCount: number;
  /** Ronde suisse : nombre de rondes (null = log2 du nombre de participants, arrondi au-dessus). */
  swissRounds: number | null;
  /** FFA : participants par match (null = tous dans le même match). */
  lobbySize: number | null;
  /** FFA : nombre de manches jouées. */
  ffaRounds: number;
  /** Double élimination : finale rejouée si le joueur venu des perdants gagne la première. */
  grandFinalReset: boolean;
}

/** Qualification depuis une étape précédente (ex. 2 premiers de chaque poule). */
export interface Qualification {
  fromPhaseId: string;
  /** Nombre de qualifiés par poule (ou au total si l'étape n'a pas de poules). */
  perGroup: number;
  /** 'cross' : 1er de A contre 2e de B… (2 qualifiés par poule) ; 'standard' : seeds par rang. */
  pairing: 'cross' | 'standard';
}

export interface EnginePhase {
  id: string;
  name: string;
  order: number;
  format: EngineFormat;
  settings: PhaseSettings;
  qualification: Qualification | null;
}

/** D'où vient l'occupant d'un emplacement. null = placé directement à la génération. */
export type SlotSource =
  | { type: 'winner'; matchId: string }
  | { type: 'loser'; matchId: string }
  | { type: 'qualified'; phaseId: string; group: string | null; rank: number };

export interface EngineSlot {
  participantId: string | null;
  /** Manches gagnées (duel) ou points marqués (FFA). */
  score: number | null;
  /** FFA : place obtenue dans ce match (1 = premier). */
  placement?: number | null;
  source: SlotSource | null;
}

export interface EngineMatch {
  id: string;
  phaseId: string;
  group: string | null;
  round: number;
  roundName: string;
  /** Position du match dans son tour (0, 1, 2…), pour l'affichage. */
  position: number;
  bestOf: number;
  status: TournamentStatus;
  slots: EngineSlot[];
  winnerId: string | null;
  forfeit: boolean;
  /** Match sans adversaire : qualifié d'office. */
  bye: boolean;
  /** Match pas joué (revanche de grande finale inutile). */
  skipped: boolean;
  /** Double élimination : id de la grande finale dont ce match est la revanche. */
  resetOf: string | null;
  games: ImportedGame[];
}

/** Un participant qui entre dans une étape : soit connu, soit « qualifié de l'étape X ». */
export interface Entrant {
  seed: number;
  participantId: string | null;
  source: SlotSource | null;
}

export interface StandingRow {
  participantId: string;
  rank: number;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  gamesWon: number;
  gamesLost: number;
  buchholz: number;
}

export const DEFAULT_SETTINGS: PhaseSettings = {
  bestOf: 1,
  bestOfByRound: {},
  points: { win: 3, draw: 1, loss: 0 },
  placementPoints: [10, 7, 5, 4, 3, 2, 1],
  tiebreakers: ['head_to_head', 'game_difference', 'buchholz', 'seed'],
  seeding: 'auto',
  groupCount: 1,
  swissRounds: null,
  lobbySize: null,
  ffaRounds: 3,
  grandFinalReset: true,
};

export const bestOfFor = (settings: PhaseSettings, round: number) =>
  settings.bestOfByRound[String(round)] ?? settings.bestOf;

/** Nom de poule : 0 → « A », 1 → « B »… */
export const groupName = (index: number) => String.fromCharCode(65 + index);
