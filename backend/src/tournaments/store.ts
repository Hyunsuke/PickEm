// Lecture et écriture d'un tournoi interne dans Firestore, et recalcul après un résultat.

import type { DocumentReference } from 'firebase-admin/firestore';
import { audit } from '../audit.js';
import { HttpError } from '../errors.js';
import { db } from '../firebase.js';
import { oneAtATime } from '../oneAtATime.js';
import type { PredictionModes } from '../predictions/modes.js';
import type { GameDefinition } from '../games/routes.js';
import {
  computeStandings,
  resolveTournament,
  type EngineMatch,
  type EnginePhase,
  type StandingRow,
} from './engine/index.js';
import type { MatchDoc, ParticipantDoc, TournamentConfig } from './model.js';
import type { TournamentStatus } from '../connectors/types.js';

/** Document d'un tournoi. Les champs de configuration n'existent que pour un tournoi interne. */
export type TournamentData = TournamentConfig & {
  game: string;
  status: TournamentStatus;
  source: string;
  readOnly: boolean;
  /** Mode de pronostic (absent : match par match). */
  predictions?: PredictionModes | null;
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

export async function loadGame(gameId: unknown): Promise<GameDefinition | null> {
  if (typeof gameId !== 'string' || !gameId) return null;
  const snapshot = await db.collection('games').doc(gameId).get();
  return (snapshot.data() as GameDefinition | undefined) ?? null;
}

/** Champs du moteur dans un document de match (le reste : horaire, déclarations, litige…). */
export const engineFields = (match: EngineMatch): EngineMatch => ({
  id: match.id,
  phaseId: match.phaseId,
  group: match.group,
  round: match.round,
  roundName: match.roundName,
  position: match.position,
  bestOf: match.bestOf,
  status: match.status,
  slots: match.slots,
  winnerId: match.winnerId,
  forfeit: match.forfeit,
  bye: match.bye,
  skipped: match.skipped,
  resetOf: match.resetOf,
  games: match.games,
});

/**
 * Écritures groupées sans limite de taille : Firestore refuse plus de 500 opérations par
 * batch, on enchaîne donc plusieurs batchs (gros arbres, gros imports).
 */
export function chunkedBatch() {
  let batch = db.batch();
  let count = 0;
  const pending: Promise<unknown>[] = [];
  const flushIfFull = () => {
    if (++count < 450) return;
    pending.push(batch.commit());
    batch = db.batch();
    count = 0;
  };
  return {
    set(ref: DocumentReference, data: object, options?: { merge: boolean }) {
      if (options) batch.set(ref, data, options);
      else batch.set(ref, data);
      flushIfFull();
    },
    delete(ref: DocumentReference) {
      batch.delete(ref);
      flushIfFull();
    },
    async commit() {
      pending.push(batch.commit());
      await Promise.all(pending);
    },
  };
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Recalcule un tournoi interne à partir de ses résultats : avancement de l'arbre,
 * qualifiés, rondes suisses suivantes, statut des étapes, classement final.
 * Seuls les documents qui changent sont réécrits. Les résultats effacés par une
 * correction sont notés dans le journal d'audit.
 *
 * Un seul recalcul à la fois par tournoi : si deux résultats arrivent en même temps,
 * le second recalcul attend la fin du premier et repart de l'état à jour.
 */
export function refreshTournament(id: string, actorId: string | null = null) {
  return oneAtATime(`tournament:${id}`, () => recompute(id, actorId));
}

async function recompute(id: string, actorId: string | null) {
  const tournament = await loadTournament(id);
  if (tournament.data.readOnly || tournament.matches.length === 0) return;
  const ref = tournamentRef(id);

  const result = resolveTournament(
    tournament.phases,
    tournament.matches,
    tournament.participants.map((p) => ({
      id: p.id,
      seed: p.seed,
      disqualified: p.status === 'disqualified',
    })),
  );

  const batch = chunkedBatch();
  const before = new Map(tournament.matches.map((m) => [m.id, m]));
  for (const match of result.matches) {
    const old = before.get(match.id);
    const fields = engineFields(match);
    if (!old) {
      batch.set(ref.collection('matches').doc(match.id), {
        ...fields,
        startAt: null,
        durationMinutes: null,
        station: null,
        reports: {},
        dispute: null,
        forfeitReason: null,
      });
    } else if (!sameJson(engineFields(old), fields)) {
      const cleared = result.invalidated.includes(match.id);
      batch.set(
        ref.collection('matches').doc(match.id),
        cleared ? { ...fields, reports: {}, dispute: null, forfeitReason: null } : fields,
        { merge: true },
      );
    }
  }

  const seeds = new Map(tournament.participants.map((p) => [p.id, p.seed ?? Infinity]));
  for (const phase of tournament.phases) {
    const status = result.phaseStatus.get(phase.id) ?? 'pending';
    const standings = liveStandings(phase, result.matches, seeds);
    const old = phase as unknown as { standings?: unknown };
    if (phase.status !== status || !sameJson(old.standings ?? null, standings)) {
      batch.set(ref.collection('phases').doc(phase.id), { status, standings }, { merge: true });
    }
  }

  for (const participant of tournament.participants) {
    const placement = result.placements?.get(participant.id) ?? null;
    if (participant.placement !== placement) {
      batch.set(ref.collection('participants').doc(participant.id), { placement }, { merge: true });
    }
  }

  const status = result.placements ? 'finished' : 'ongoing';
  if (tournament.data.status !== status) batch.set(ref, { status }, { merge: true });
  await batch.commit();

  for (const matchId of result.invalidated) {
    const old = before.get(matchId);
    await audit('result_invalidated', actorId, id, {
      matchId,
      roundName: old?.roundName,
      previousWinnerId: old?.winnerId ?? null,
      reason: 'Un résultat précédent a changé : l’affiche de ce match n’est plus la même',
    });
  }
}

/**
 * Classement en direct d'une étape à classement (poules, suisse, FFA), par poule, d'après
 * les matchs déjà terminés. null pour un arbre à élimination.
 * Stocké dans le document de l'étape : le web, le mobile et le dashboard le lisent tel quel.
 */
function liveStandings(phase: EnginePhase, matches: EngineMatch[], seeds: Map<string, number>) {
  if (phase.format === 'single_elimination' || phase.format === 'double_elimination') return null;
  const own = matches.filter((m) => m.phaseId === phase.id);
  if (own.length === 0) return null;
  const groups: { group: string | null; rows: StandingRow[] }[] = [];
  for (const group of [...new Set(own.map((m) => m.group))].sort()) {
    const inGroup = own.filter((m) => m.group === group);
    const ids = [...new Set(inGroup.flatMap((m) => m.slots.map((s) => s.participantId)))].filter(
      (id): id is string => id !== null,
    );
    groups.push({ group, rows: computeStandings(inGroup, ids, phase.settings, seeds) });
  }
  return groups;
}

/** Tous les comptes liés à ces participants (pour les notifications). */
export function userIdsOf(participants: Stored<ParticipantDoc>[], ids: (string | null)[]) {
  return participants.filter((p) => ids.includes(p.id)).flatMap((p) => p.memberIds ?? []);
}
