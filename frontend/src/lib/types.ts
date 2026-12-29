// Forme des documents Firestore lus par le web.
// Référence : docs/technique/modele-donnees.md (même forme que backend/src/connectors/types.ts).
// Les champs facultatifs (?) n'existent que pour les tournois internes.
import type { Timestamp } from 'firebase/firestore';
import type { PredictionMode } from './fullBracket.ts';

export type Status = 'upcoming' | 'ongoing' | 'finished';

export interface CustomField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'choice';
  required: boolean;
  choices: string[];
}

export interface Tournament {
  id: string;
  name: string;
  game: string;
  status: Status;
  startAt: Timestamp | null;
  source: string;
  readOnly: boolean;
  sourceUrl: string | null;
  lastSyncedAt: Timestamp | null;
  syncError: string | null;
  // Tournois internes
  gameId?: string;
  endAt?: Timestamp | null;
  location?: { mode: 'online' | 'onsite' | 'hybrid'; address: string | null };
  visibility?: 'public' | 'invite';
  description?: string;
  rules?: string;
  participantType?: 'solo' | 'team';
  teamSize?: { min: number; max: number } | null;
  registration?: { mode: 'open' | 'approval'; maxParticipants: number; closesAt: Timestamp | null };
  customFields?: CustomField[];
  checkIn?: { opensAt: Timestamp; closesAt: Timestamp } | null;
  isTemplate?: boolean;
  /** Barème des pronostics (absent = barème par défaut). */
  scoring?: Scoring | null;
  /** Mode de pronostic (absent = match par match). */
  predictions?: { mode: PredictionMode; phases: Record<string, PredictionMode> } | null;
}

export interface Scoring {
  winnerPoints: number;
  exactScoreBonus: number;
  bracketPoints: number;
  roundGrowth: number;
}

export type Tiebreaker = 'head_to_head' | 'game_difference' | 'games_won' | 'buchholz' | 'seed';

export interface PhaseSettings {
  bestOf: number;
  bestOfByRound: Record<string, number>;
  points: { win: number; draw: number; loss: number };
  placementPoints: number[];
  tiebreakers: Tiebreaker[];
  seeding: 'auto' | 'manual';
  groupCount: number;
  swissRounds: number | null;
  lobbySize: number | null;
  ffaRounds: number;
  grandFinalReset: boolean;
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

export interface Phase {
  id: string;
  name: string;
  order: number;
  format: string;
  // Tournois internes
  settings?: PhaseSettings;
  qualification?: { fromPhaseId: string; perGroup: number; pairing: 'cross' | 'standard' } | null;
  status?: 'pending' | 'ongoing' | 'finished';
  standings?: { group: string | null; rows: StandingRow[] }[] | null;
}

export type ParticipantStatus =
  | 'pending'
  | 'registered'
  | 'waitlist'
  | 'checked_in'
  | 'absent'
  | 'withdrawn'
  | 'rejected'
  | 'disqualified';

export interface Member {
  userId: string | null;
  name: string;
  role: 'starter' | 'sub';
}

export interface Participant {
  id: string;
  name: string;
  seed: number | null;
  placement: number | null;
  // Tournois internes
  status?: ParticipantStatus;
  memberIds?: string[];
  captainId?: string | null;
  members?: Member[];
  fields?: Record<string, string | number>;
  registeredAt?: Timestamp;
  checkedInAt?: Timestamp | null;
}

export interface Slot {
  participantId: string | null;
  score: number | null;
  placement?: number | null;
  /** D'où vient l'occupant de la place (tournois internes). */
  source?: { type: 'winner' | 'loser' | 'qualified'; matchId?: string } | null;
}

export interface Dispute {
  status: 'open' | 'resolved';
  reason: string;
  evidenceUrl: string | null;
  /** Pièce jointe : seulement sa description, le fichier se télécharge via l'API. */
  evidenceFile?: { id: string; name: string; type: string; size: number } | null;
  openedBy: string;
  decision: string | null;
}

/** Une manche jouée (aussi la forme envoyée à l'API). */
export interface PlayedGame {
  number: number;
  winnerId: string | null;
  map: string | null;
  stats: { participantId: string; key: string; value: string | number }[];
}

export interface Match {
  id: string;
  phaseId: string;
  group: string | null;
  round: number;
  roundName: string;
  status: Status;
  winnerId: string | null;
  forfeit: boolean;
  slots: Slot[];
  startAt?: Timestamp | null;
  /** Heure du résultat (tournois internes). */
  resultAt?: Timestamp | null;
  // Tournois internes
  position?: number;
  bestOf?: number;
  bye?: boolean;
  skipped?: boolean;
  /** Revanche de grande finale : id de la grande finale. */
  resetOf?: string | null;
  /** Se pronostique seulement dans l'arbre complet de sa phase. */
  bracketOnly?: boolean;
  durationMinutes?: number | null;
  station?: string | null;
  reports?: Record<
    string,
    { scores: number[] | null; ranking: string[] | null; games?: PlayedGame[]; by: string }
  >;
  /** Manches relevées et leurs statistiques. */
  games?: PlayedGame[];
  dispute?: Dispute | null;
  forfeitReason?: 'forfeit' | 'disqualification' | 'late' | null;
}

export interface GameStat {
  key: string;
  label: string;
  type: 'choice' | 'number' | 'boolean';
  choices: string[];
}

export interface Game {
  id: string;
  name: string;
  kind: 'esport' | 'board' | 'sport' | 'other';
  stats: GameStat[];
}

export interface Notification {
  id: string;
  type: string;
  message: string;
  tournamentId: string;
  matchId: string | null;
  read: boolean;
  at: Timestamp;
}

export const STATUS_LABELS: Record<Status, string> = {
  upcoming: 'À venir',
  ongoing: 'En cours',
  finished: 'Terminé',
};

export const SOURCE_LABELS: Record<string, string> = { startgg: 'start.gg', internal: 'NOSTRA' };

export const FORMAT_LABELS: Record<string, string> = {
  single_elimination: 'Élimination simple',
  double_elimination: 'Double élimination',
  round_robin: 'Poules (round robin)',
  swiss: 'Ronde suisse',
  ffa: 'FFA (chacun pour soi)',
  other: 'Autre format',
};

export const PARTICIPANT_STATUS_LABELS: Record<ParticipantStatus, string> = {
  pending: 'En attente de validation',
  registered: 'Inscrit',
  waitlist: 'Liste d’attente',
  checked_in: 'Check-in fait',
  absent: 'Absent (check-in manqué)',
  withdrawn: 'Désinscrit',
  rejected: 'Refusé',
  disqualified: 'Disqualifié',
};

export const LOCATION_LABELS = { online: 'En ligne', onsite: 'En présentiel', hybrid: 'Mixte' };

export const TIEBREAKER_LABELS: Record<Tiebreaker, string> = {
  head_to_head: 'Confrontation directe',
  game_difference: 'Différence de manches',
  games_won: 'Manches gagnées',
  buchholz: 'Buchholz (force des adversaires)',
  seed: 'Seed',
};

export const ROLE_LABELS: Record<string, string> = {
  spectator: 'Spectateur',
  player: 'Joueur',
  admin: 'Administrateur',
};

export const formatDate = (date: Timestamp | null | undefined) =>
  date ? date.toDate().toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

/** Valeur pour un champ <input type="datetime-local"> (heure locale). */
export function toLocalInput(date: Timestamp | Date | null | undefined) {
  if (!date) return '';
  const d = date instanceof Date ? date : date.toDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Valeur d'un champ datetime-local → date ISO pour l'API (null si vide). */
export const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : null);
