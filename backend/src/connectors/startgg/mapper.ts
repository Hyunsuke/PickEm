// Conversion des réponses start.gg vers le modèle de la plateforme.
// Fonctions pures (aucun appel réseau) : faciles à tester.

import type {
  ImportedMatch,
  ImportedTournament,
  PhaseFormat,
  SearchResult,
  TournamentStatus,
} from '../types.js';

// Formes brutes renvoyées par start.gg (seulement les champs demandés dans queries.ts).
// Les id start.gg sont des nombres ; les dates sont des timestamps Unix en secondes.
type Id = number | string;

export interface RawEventSummary {
  id: Id;
  name: string;
  slug: string;
  startAt: number | null;
  videogame: { name: string } | null;
}

export interface RawEvent extends RawEventSummary {
  state: string | null;
  tournament: { name: string } | null;
  phases: { id: Id; name: string; phaseOrder: number | null; bracketType: string | null }[] | null;
}

export interface RawEntrant {
  id: Id;
  name: string;
  initialSeedNum: number | null;
  standing: { placement: number | null } | null;
}

export interface RawSet {
  id: Id;
  round: number | null;
  fullRoundText: string | null;
  winnerId: number | null;
  state: number | null;
  startAt: number | null;
  phaseGroup: { displayIdentifier: string | null; phase: { id: Id } | null } | null;
  slots: { entrant: { id: Id } | null; standing: RawSlotStanding | null }[] | null;
  games:
    | {
        orderNum: number;
        winnerId: number | null;
        stage: { name: string } | null;
        selections: { entrant: { id: Id } | null; character: { name: string } | null }[] | null;
      }[]
    | null;
}

interface RawSlotStanding {
  stats: { score: { value: number | null } | null } | null;
}

const toDate = (seconds: number | null) => (seconds ? new Date(seconds * 1000) : null);
const toId = (id: Id | null | undefined) => (id == null ? null : String(id));

const eventUrl = (slug: string) => `https://www.start.gg/${slug}`;

const FORMATS: Record<string, PhaseFormat> = {
  SINGLE_ELIMINATION: 'single_elimination',
  DOUBLE_ELIMINATION: 'double_elimination',
  ROUND_ROBIN: 'round_robin',
  SWISS: 'swiss',
};

export function toSearchResult(event: RawEventSummary, tournamentName: string): SearchResult {
  return {
    externalId: String(event.id),
    name: `${tournamentName} – ${event.name}`,
    game: event.videogame?.name ?? 'Jeu inconnu',
    startAt: toDate(event.startAt),
    sourceUrl: eventUrl(event.slug),
  };
}

function toEventStatus(state: string | null): TournamentStatus {
  if (state === 'COMPLETED') return 'finished';
  if (state === 'ACTIVE') return 'ongoing';
  return 'upcoming';
}

// État d'un set sur start.gg : 1 = pas commencé, 2 = en cours, 3 = terminé.
function toSetStatus(set: RawSet): TournamentStatus {
  if (set.winnerId != null || set.state === 3) return 'finished';
  if (set.state === 2) return 'ongoing';
  return 'upcoming';
}

export function toMatch(set: RawSet): ImportedMatch {
  // start.gg met un score de -1 au joueur disqualifié ou forfait.
  const slots = (set.slots ?? []).map((slot) => {
    const score = slot.standing?.stats?.score?.value ?? null;
    return { participantId: toId(slot.entrant?.id), rawScore: score };
  });

  return {
    id: String(set.id),
    phaseId: toId(set.phaseGroup?.phase?.id) ?? '',
    group: set.phaseGroup?.displayIdentifier ?? null,
    round: set.round ?? 0,
    roundName: set.fullRoundText ?? '',
    status: toSetStatus(set),
    startAt: toDate(set.startAt),
    winnerId: toId(set.winnerId),
    forfeit: slots.some((slot) => slot.rawScore != null && slot.rawScore < 0),
    slots: slots.map(({ participantId, rawScore }) => ({
      participantId,
      score: rawScore != null && rawScore >= 0 ? rawScore : null,
    })),
    games: (set.games ?? []).map((game) => ({
      number: game.orderNum,
      winnerId: toId(game.winnerId),
      map: game.stage?.name ?? null,
      stats: (game.selections ?? []).flatMap((selection) =>
        selection.entrant && selection.character
          ? [
              {
                participantId: String(selection.entrant.id),
                key: 'character',
                value: selection.character.name,
              },
            ]
          : [],
      ),
    })),
  };
}

export function toTournament(
  event: RawEvent,
  entrants: RawEntrant[],
  sets: RawSet[],
): ImportedTournament {
  return {
    externalId: String(event.id),
    name: `${event.tournament?.name ?? ''} – ${event.name}`,
    game: event.videogame?.name ?? 'Jeu inconnu',
    sourceUrl: eventUrl(event.slug),
    startAt: toDate(event.startAt),
    status: toEventStatus(event.state),
    phases: (event.phases ?? []).map((phase) => ({
      id: String(phase.id),
      name: phase.name,
      order: phase.phaseOrder ?? 0,
      format: FORMATS[phase.bracketType ?? ''] ?? 'other',
    })),
    participants: entrants.map((entrant) => ({
      id: String(entrant.id),
      name: entrant.name,
      seed: entrant.initialSeedNum,
      placement: entrant.standing?.placement ?? null,
    })),
    matches: sets.map(toMatch),
  };
}
