// Lecture d'un tournoi interne dans Firestore.

import type { TournamentStatus } from '../connectors/types.js';
import { HttpError } from '../errors.js';
import { db } from '../firebase.js';
import type { EnginePhase } from './engine/index.js';
import type { MatchDoc, ParticipantDoc, TournamentConfig } from './model.js';

/** Document d'un tournoi. Les champs de configuration n'existent que pour un tournoi interne. */
export type TournamentData = TournamentConfig & {
  game: string;
  status: TournamentStatus;
  source: string;
  readOnly: boolean;
};

export type Stored<T> = T & { id: string };

export interface LoadedTournament {
  id: string;
  data: TournamentData;
  phases: Stored<EnginePhase & { status: string }>[];
  participants: Stored<ParticipantDoc>[];
  matches: Stored<MatchDoc>[];
}

export const tournamentRef = (id: string) => db.collection('tournaments').doc(id);

/** Charge un tournoi et ses sous-collections. 404 s'il n'existe pas. */
export async function loadTournament(id: string): Promise<LoadedTournament> {
  const ref = tournamentRef(id);
  const [snapshot, phases, participants, matches] = await Promise.all([
    ref.get(),
    ref.collection('phases').get(),
    ref.collection('participants').get(),
    ref.collection('matches').get(),
  ]);
  if (!snapshot.exists) throw new HttpError(404, 'Tournoi introuvable');
  const list = <T>(docs: { id: string; data: () => unknown }[]) =>
    docs.map((doc) => ({ ...(doc.data() as T), id: doc.id }));
  return {
    id,
    data: (snapshot.data() ?? {}) as TournamentData,
    phases: list<EnginePhase & { status: string }>(phases.docs).sort((a, b) => a.order - b.order),
    participants: list<ParticipantDoc>(participants.docs),
    matches: list<MatchDoc>(matches.docs),
  };
}

/** Refuse toute modification d'un tournoi importé (ses résultats viennent de la source). */
export function assertInternal(tournament: LoadedTournament) {
  if (tournament.data.readOnly)
    throw new HttpError(403, 'Tournoi importé : les résultats viennent de la source');
}
