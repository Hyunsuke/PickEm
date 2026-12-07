// Contrat commun à tous les connecteurs (start.gg aujourd'hui, une autre plateforme demain).
// Un connecteur convertit les données de sa source vers le modèle de la plateforme
// (voir docs/technique/modele-donnees.md) : le reste du code ne connaît jamais la source.

export type TournamentStatus = 'upcoming' | 'ongoing' | 'finished';

export type PhaseFormat =
  'single_elimination' | 'double_elimination' | 'round_robin' | 'swiss' | 'ffa' | 'other';

/** Un résultat de recherche : un tournoi qu'on peut importer. */
export interface SearchResult {
  externalId: string;
  name: string;
  game: string;
  startAt: Date | null;
  sourceUrl: string;
}

/** Une manche. Les statistiques (personnage joué…) sont des paires clé/valeur par participant. */
export interface ImportedGame {
  number: number;
  winnerId: string | null;
  map: string | null;
  stats: { participantId: string; key: string; value: string | number }[];
}

export interface ImportedMatch {
  id: string;
  phaseId: string;
  /** Poule du match dans sa phase (ex. « A1 »). Une phase sans poules n'en a qu'une. */
  group: string | null;
  /** Numéro du tour. Négatif = tableau des perdants (double élimination). */
  round: number;
  roundName: string;
  status: TournamentStatus;
  startAt: Date | null;
  winnerId: string | null;
  /** Vrai si un participant a été disqualifié ou a déclaré forfait. */
  forfeit: boolean;
  /** Un emplacement par participant (2 en duel, plus en FFA). participantId null = place vide. */
  slots: { participantId: string | null; score: number | null }[];
  games: ImportedGame[];
}

/** Un tournoi complet, déjà au format de la plateforme. Les id sont ceux de la source. */
export interface ImportedTournament {
  externalId: string;
  name: string;
  game: string;
  sourceUrl: string;
  startAt: Date | null;
  status: TournamentStatus;
  phases: { id: string; name: string; order: number; format: PhaseFormat }[];
  participants: { id: string; name: string; seed: number | null; placement: number | null }[];
  matches: ImportedMatch[];
}

export interface Connector {
  /** Valeur stockée dans le champ `source` du tournoi, ex. 'startgg'. */
  source: string;
  /** Recherche par nom, ou à partir d'une URL collée par l'admin. */
  search(text: string): Promise<SearchResult[]>;
  /** Récupère toutes les données d'un tournoi. */
  fetchTournament(externalId: string): Promise<ImportedTournament>;
}
