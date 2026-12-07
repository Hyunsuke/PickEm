// Forme des documents Firestore lus par le web.
// Référence : docs/technique/modele-donnees.md (même forme que backend/src/connectors/types.ts).
import type { Timestamp } from 'firebase/firestore';

export type Status = 'upcoming' | 'ongoing' | 'finished';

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
}

export interface Phase {
  id: string;
  name: string;
  order: number;
  format: string;
}

export interface Participant {
  id: string;
  name: string;
  seed: number | null;
  placement: number | null;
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
  slots: { participantId: string | null; score: number | null }[];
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

export const STATUS_LABELS: Record<Status, string> = {
  upcoming: 'À venir',
  ongoing: 'En cours',
  finished: 'Terminé',
};

export const SOURCE_LABELS: Record<string, string> = { startgg: 'start.gg' };

export const formatDate = (date: Timestamp | null) =>
  date ? date.toDate().toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
