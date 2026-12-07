// Formats « à tableau » : poules (round robin), ronde suisse et FFA (chacun pour soi).

import { computeStandings } from './standings.js';
import {
  bestOfFor,
  groupName,
  type EngineMatch,
  type EngineSlot,
  type Entrant,
  type PhaseSettings,
} from './types.js';

const slotOf = (entrant: Entrant | null): EngineSlot => ({
  participantId: entrant?.participantId ?? null,
  score: null,
  source: entrant?.source ?? null,
});

const baseMatch = (
  phaseId: string,
  id: string,
  group: string | null,
  round: number,
  roundName: string,
  position: number,
  settings: PhaseSettings,
  slots: EngineSlot[],
): EngineMatch => ({
  id: `${phaseId}_${id}`,
  phaseId,
  group,
  round,
  roundName,
  position,
  bestOf: bestOfFor(settings, round),
  status: 'upcoming',
  slots,
  winnerId: null,
  forfeit: false,
  bye: false,
  skipped: false,
  resetOf: null,
  games: [],
});

const bySeed = (entrants: Entrant[]) => [...entrants].sort((a, b) => a.seed - b.seed);

/**
 * Répartition en serpentin : avec 2 poules, seeds 1→A, 2→B, 3→B, 4→A…
 * Les meilleurs seeds sont ainsi répartis équitablement.
 */
export function snakeGroups<T>(items: T[], groupCount: number): T[][] {
  const groups: T[][] = Array.from({ length: groupCount }, () => []);
  items.forEach((item, index) => {
    const row = Math.floor(index / groupCount);
    const column = index % groupCount;
    groups[row % 2 === 0 ? column : groupCount - 1 - column]!.push(item);
  });
  return groups;
}

/** Poules : chacun rencontre tous les autres de sa poule (méthode du cercle). */
export function generateRoundRobin(
  phaseId: string,
  entrants: Entrant[],
  settings: PhaseSettings,
): EngineMatch[] {
  const groupCount = Math.max(1, Math.min(settings.groupCount, Math.floor(entrants.length / 2)));
  const matches: EngineMatch[] = [];

  snakeGroups(bySeed(entrants), groupCount).forEach((members, groupIndex) => {
    const group = groupName(groupIndex);
    const list: (Entrant | null)[] = [...members];
    if (list.length % 2 === 1) list.push(null); // null = au repos ce tour-ci
    const rounds = list.length - 1;

    for (let round = 1; round <= rounds; round++) {
      let position = 0;
      for (let i = 0; i < list.length / 2; i++) {
        const a = list[i]!;
        const b = list[list.length - 1 - i]!;
        if (a && b) {
          matches.push(
            baseMatch(
              phaseId,
              `g${group}_${round}_${i}`,
              group,
              round,
              `Journée ${round}`,
              position++,
              settings,
              [slotOf(a), slotOf(b)],
            ),
          );
        }
      }
      // Rotation : le premier reste fixe, les autres tournent d'un cran.
      list.splice(1, 0, list.pop()!);
    }
  });
  return matches;
}

export const swissRoundCount = (settings: PhaseSettings, participants: number) =>
  settings.swissRounds ?? Math.max(1, Math.ceil(Math.log2(Math.max(participants, 2))));

const swissMatch = (
  phaseId: string,
  round: number,
  position: number,
  settings: PhaseSettings,
  slots: EngineSlot[],
) =>
  baseMatch(
    phaseId,
    `s${round}_${position}`,
    null,
    round,
    `Ronde ${round}`,
    position,
    settings,
    slots,
  );

/** Ronde suisse, ronde 1 : moitié haute contre moitié basse (1 contre n/2+1…). */
export function generateSwissFirstRound(
  phaseId: string,
  entrants: Entrant[],
  settings: PhaseSettings,
): EngineMatch[] {
  const ordered = bySeed(entrants);
  const bye = ordered.length % 2 === 1 ? ordered.pop()! : null;
  const half = ordered.length / 2;
  const matches = ordered
    .slice(0, half)
    .map((top, i) =>
      swissMatch(phaseId, 1, i, settings, [slotOf(top), slotOf(ordered[half + i]!)]),
    );
  if (bye)
    matches.push(swissMatch(phaseId, 1, matches.length, settings, [slotOf(bye), slotOf(null)]));
  return matches;
}

/**
 * Ronde suisse, rondes suivantes : appariement par score, sans revanche.
 * Le dernier du classement qui n'a pas encore été exempt reçoit l'exemption (comptée comme
 * une victoire). Renvoie null si la ronde en cours n'est pas finie ou si toutes sont jouées.
 */
export function nextSwissRound(
  phaseId: string,
  settings: PhaseSettings,
  matches: EngineMatch[],
  seeds: Map<string, number>,
): EngineMatch[] | null {
  const played = matches.filter((match) => match.phaseId === phaseId);
  const lastRound = Math.max(0, ...played.map((match) => match.round));
  if (played.some((match) => match.status !== 'finished')) return null;
  if (lastRound >= swissRoundCount(settings, seeds.size)) return null;

  const standings = computeStandings(played, [...seeds.keys()], settings, seeds);
  const order = standings.map((row) => row.participantId);
  const opponents = new Map<string, Set<string>>(order.map((id) => [id, new Set()]));
  const hadBye = new Set<string>();
  for (const match of played) {
    const ids = match.slots.map((slot) => slot.participantId).filter((id) => id !== null);
    if (ids.length === 1) hadBye.add(ids[0]!);
    for (const id of ids) for (const other of ids) if (id !== other) opponents.get(id)?.add(other);
  }

  let bye: string | null = null;
  if (order.length % 2 === 1) {
    bye = [...order].reverse().find((id) => !hadBye.has(id)) ?? order.at(-1)!;
    order.splice(order.indexOf(bye), 1);
  }

  // Recherche avec retour arrière : on prend le mieux classé, on lui donne l'adversaire le
  // plus proche au classement qu'il n'a pas encore affronté.
  const pair = (remaining: string[], allowRematch: boolean): [string, string][] | null => {
    if (remaining.length === 0) return [];
    const [first, ...rest] = remaining;
    for (const candidate of rest) {
      if (!allowRematch && opponents.get(first!)?.has(candidate)) continue;
      const others = pair(
        rest.filter((id) => id !== candidate),
        allowRematch,
      );
      if (others) return [[first!, candidate], ...others];
    }
    return null;
  };
  const pairs = pair(order, false) ?? pair(order, true)!;

  const round = lastRound + 1;
  const slot = (participantId: string | null): EngineSlot => ({
    participantId,
    score: null,
    source: null,
  });
  const next = pairs.map(([a, b], i) =>
    swissMatch(phaseId, round, i, settings, [slot(a), slot(b)]),
  );
  if (bye) next.push(swissMatch(phaseId, round, next.length, settings, [slot(bye), slot(null)]));
  return next;
}

/**
 * FFA : plusieurs participants par match, points selon la place.
 * Toutes les manches sont générées d'avance ; d'une manche à l'autre, les groupes sont
 * mélangés pour que chacun croise des adversaires différents.
 */
export function generateFfa(phaseId: string, entrants: Entrant[], settings: PhaseSettings) {
  const ordered = bySeed(entrants);
  const lobbies = settings.lobbySize
    ? Math.max(1, Math.ceil(ordered.length / settings.lobbySize))
    : 1;
  const matches: EngineMatch[] = [];

  for (let round = 1; round <= settings.ffaRounds; round++) {
    const groups: Entrant[][] = Array.from({ length: lobbies }, () => []);
    ordered.forEach((entrant, index) => {
      const lobby = ((index % lobbies) + (round - 1) * Math.floor(index / lobbies)) % lobbies;
      groups[lobby]!.push(entrant);
    });
    groups.forEach((members, lobby) => {
      const name = lobbies > 1 ? `Manche ${round} – Groupe ${groupName(lobby)}` : `Manche ${round}`;
      matches.push(
        baseMatch(
          phaseId,
          `f${round}_${lobby}`,
          null,
          round,
          name,
          lobby,
          settings,
          members.map(slotOf),
        ),
      );
    });
  }
  return matches;
}
