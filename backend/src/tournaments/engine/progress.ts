// Avancement de l'arbre et recalcul en cascade.
//
// Le moteur ne fait jamais « le vainqueur monte d'un cran » au fil de l'eau : à chaque
// changement, il repart des résultats enregistrés et recalcule qui occupe chaque emplacement.
// Si un score est corrigé et qu'un autre participant se qualifie, les matchs suivants dont
// l'affiche change perdent leur résultat (renvoyés dans `invalidated`, pour le journal d'audit).

import { nextSwissRound } from './groups.js';
import { computeStandings } from './standings.js';
import type { EngineMatch, EnginePhase, SlotSource, StandingRow } from './types.js';

export interface EngineParticipant {
  id: string;
  seed: number | null;
  disqualified: boolean;
}

export interface ResolveResult {
  matches: EngineMatch[];
  /** Matchs dont le résultat a été effacé parce que leur affiche a changé. */
  invalidated: string[];
  phaseStatus: Map<string, 'pending' | 'ongoing' | 'finished'>;
  /** Classement final (1 = vainqueur), seulement quand toutes les étapes sont terminées. */
  placements: Map<string, number> | null;
}

const clone = (match: EngineMatch): EngineMatch => structuredClone(match);

const present = (match: EngineMatch) =>
  match.slots.map((slot) => slot.participantId).filter((id): id is string => id !== null);

const clearResult = (match: EngineMatch) => {
  match.status = 'upcoming';
  match.winnerId = null;
  match.forfeit = false;
  match.bye = false;
  match.skipped = false;
  match.games = [];
  for (const slot of match.slots) {
    slot.score = null;
    if (slot.placement !== undefined) slot.placement = null;
  }
};

/** Ordre de traitement : un match passe après les matchs dont il attend le vainqueur ou le perdant. */
function topological(matches: EngineMatch[]) {
  const byId = new Map(matches.map((match) => [match.id, match]));
  const done = new Set<string>();
  const ordered: EngineMatch[] = [];
  const visit = (match: EngineMatch) => {
    if (done.has(match.id)) return;
    done.add(match.id);
    for (const slot of match.slots) {
      if (slot.source && slot.source.type !== 'qualified') {
        const before = byId.get(slot.source.matchId);
        if (before) visit(before);
      }
    }
    const reset = match.resetOf ? byId.get(match.resetOf) : undefined;
    if (reset) visit(reset);
    ordered.push(match);
  };
  [...matches].sort((a, b) => a.round - b.round || a.position - b.position).forEach(visit);
  return ordered;
}

const seedMap = (participants: EngineParticipant[]) =>
  new Map(participants.map((p) => [p.id, p.seed ?? Number.MAX_SAFE_INTEGER]));

/** Classement d'une poule (ou d'une étape sans poule) une fois tous ses matchs terminés. */
export function groupStandings(
  phase: EnginePhase,
  matches: EngineMatch[],
  group: string | null,
  participants: EngineParticipant[],
): StandingRow[] | null {
  const inGroup = matches.filter(
    (match) => match.phaseId === phase.id && (group === null || match.group === group),
  );
  if (inGroup.length === 0 || inGroup.some((match) => match.status !== 'finished')) return null;
  const ids = [...new Set(inGroup.flatMap(present))];
  return computeStandings(inGroup, ids, phase.settings, seedMap(participants));
}

export function resolveTournament(
  phases: EnginePhase[],
  allMatches: EngineMatch[],
  participants: EngineParticipant[],
): ResolveResult {
  const ordered = [...phases].sort((a, b) => a.order - b.order);
  const phaseById = new Map(ordered.map((phase) => [phase.id, phase]));
  const disqualified = new Set(participants.filter((p) => p.disqualified).map((p) => p.id));
  const matches = allMatches.map(clone);
  const byId = new Map(matches.map((match) => [match.id, match]));
  const invalidated: string[] = [];
  const phaseStatus = new Map<string, 'pending' | 'ongoing' | 'finished'>();
  const standingsCache = new Map<string, StandingRow[] | null>();

  const qualified = (source: Extract<SlotSource, { type: 'qualified' }>) => {
    const key = `${source.phaseId}/${source.group ?? ''}`;
    if (!standingsCache.has(key)) {
      const phase = phaseById.get(source.phaseId);
      standingsCache.set(
        key,
        phase ? groupStandings(phase, matches, source.group, participants) : null,
      );
    }
    const standings = standingsCache.get(key);
    if (!standings) return { resolved: false, participantId: null };
    return {
      resolved: true,
      participantId: standings.find((row) => row.rank === source.rank)?.participantId ?? null,
    };
  };

  const resolveSlot = (source: SlotSource) => {
    if (source.type === 'qualified') return qualified(source);
    const from = byId.get(source.matchId);
    if (!from || from.status !== 'finished') return { resolved: false, participantId: null };
    if (source.type === 'winner') return { resolved: true, participantId: from.winnerId };
    const loser = from.winnerId ? (present(from).find((id) => id !== from.winnerId) ?? null) : null;
    return { resolved: true, participantId: loser };
  };

  const resolveMatch = (match: EngineMatch) => {
    let allResolved = true;
    const next = match.slots.map((slot) => {
      if (!slot.source) return slot.participantId;
      const { resolved, participantId } = resolveSlot(slot.source);
      if (!resolved) allResolved = false;
      return participantId;
    });
    const changed = next.some((id, i) => id !== match.slots[i]!.participantId);
    if (changed && !match.bye && !match.skipped && match.status !== 'upcoming') {
      invalidated.push(match.id);
      clearResult(match);
    }
    next.forEach((id, i) => (match.slots[i]!.participantId = id));

    // Revanche de grande finale : jouée seulement si le joueur venu du bas gagne la première.
    if (match.resetOf) {
      const final = byId.get(match.resetOf)!;
      const needed =
        final.status === 'finished' &&
        final.winnerId !== null &&
        final.winnerId !== final.slots[0]!.participantId;
      if (final.status === 'finished' && !needed) {
        if (match.status === 'finished' && !match.skipped) invalidated.push(match.id);
        clearResult(match);
        match.status = 'finished';
        match.skipped = true;
      } else if (match.skipped) {
        clearResult(match);
      }
      return;
    }

    const ids = present(match);
    if (allResolved && ids.length <= 1 && match.slots.length === 2) {
      // Exempt : qualifié d'office (ou personne si les deux places sont vides).
      if (!match.bye) clearResult(match);
      match.bye = true;
      match.status = 'finished';
      match.winnerId = ids[0] ?? null;
      return;
    }
    if (match.bye) clearResult(match);

    // Disqualifié : il perd par forfait tous ses matchs non joués.
    if (allResolved && match.status !== 'finished' && ids.some((id) => disqualified.has(id))) {
      const remaining = ids.filter((id) => !disqualified.has(id));
      match.status = 'finished';
      match.forfeit = true;
      match.winnerId = remaining.length === 1 ? remaining[0]! : null;
    }
  };

  for (const phase of ordered) {
    for (const match of topological(matches.filter((m) => m.phaseId === phase.id))) {
      resolveMatch(match);
    }

    if (phase.format === 'swiss') {
      const entrants = new Set(
        matches.filter((m) => m.phaseId === phase.id && m.round === 1).flatMap(present),
      );
      const seeds = new Map(
        participants.filter((p) => entrants.has(p.id)).map((p) => [p.id, p.seed ?? Infinity]),
      );
      const ready = matches.some((m) => m.phaseId === phase.id && m.round === 1);
      const newRound = ready ? nextSwissRound(phase.id, phase.settings, matches, seeds) : null;
      for (const match of newRound ?? []) {
        matches.push(match);
        byId.set(match.id, match);
        resolveMatch(match);
      }
    }

    const own = matches.filter((m) => m.phaseId === phase.id);
    let status: 'pending' | 'ongoing' | 'finished' = 'pending';
    if (own.length > 0 && own.every((m) => m.status === 'finished')) {
      status = phase.format === 'swiss' && nextSwissPending(phase, own) ? 'ongoing' : 'finished';
    } else if (own.some((m) => m.status !== 'upcoming' && !m.bye)) {
      status = 'ongoing';
    }
    phaseStatus.set(phase.id, status);
    // Les étapes suivantes lisent les classements à jour.
    for (const key of [...standingsCache.keys()]) {
      if (key.startsWith(`${phase.id}/`)) standingsCache.delete(key);
    }
  }

  const allFinished =
    ordered.length > 0 && ordered.every((phase) => phaseStatus.get(phase.id) === 'finished');
  return {
    matches,
    invalidated,
    phaseStatus,
    placements: allFinished ? finalPlacements(ordered, matches, participants) : null,
  };
}

/** Vrai si une ronde suisse doit encore être générée (cas où toutes les rondes ne sont pas créées). */
function nextSwissPending(phase: EnginePhase, own: EngineMatch[]) {
  const entrants = new Set(own.filter((m) => m.round === 1).flatMap(present));
  const rounds = Math.max(...own.map((m) => m.round));
  const total =
    phase.settings.swissRounds ?? Math.max(1, Math.ceil(Math.log2(Math.max(entrants.size, 2))));
  return rounds < total;
}

/** Ordre d'élimination dans un arbre : les éliminés le plus tard sont les mieux classés. */
function eliminationOrder(phase: EnginePhase, matches: EngineMatch[]): string[][] {
  const own = matches.filter((m) => m.phaseId === phase.id && !m.skipped);
  const loserOf = (match: EngineMatch) =>
    match.winnerId ? present(match).find((id) => id !== match.winnerId) : undefined;

  // Le dernier match joué désigne le champion et le finaliste.
  const lastRound = Math.max(...own.map((m) => m.round));
  const final = own.find((m) => m.round === lastRound)!;
  const tiers: string[][] = [[final.winnerId].filter((id) => id !== null)];
  const finalist = loserOf(final);
  if (finalist) tiers.push([finalist]);

  // Ensuite, tour par tour en remontant : le tableau des perdants en double élimination
  // (tours négatifs), sinon le tableau principal.
  const isDouble = phase.format === 'double_elimination';
  const rounds = [...new Set(own.map((m) => m.round))]
    .filter((round) => (isDouble ? round < 0 : round < lastRound))
    .sort((a, b) => (isDouble ? a - b : b - a));
  for (const round of rounds) {
    const losers = own
      .filter((m) => m.round === round && !m.bye)
      .map(loserOf)
      .filter((id): id is string => !!id);
    if (losers.length > 0) tiers.push(losers);
  }
  return tiers;
}

function finalPlacements(
  phases: EnginePhase[],
  matches: EngineMatch[],
  participants: EngineParticipant[],
): Map<string, number> {
  const placements = new Map<string, number>();
  let next = 1;
  const place = (tier: string[]) => {
    const fresh = tier.filter((id) => !placements.has(id));
    for (const id of fresh) placements.set(id, next);
    next += fresh.length;
  };

  // De la dernière étape à la première : ceux qui sont allés le plus loin d'abord.
  for (const phase of [...phases].reverse()) {
    const own = matches.filter((m) => m.phaseId === phase.id);
    if (own.length === 0) continue;
    if (phase.format === 'single_elimination' || phase.format === 'double_elimination') {
      eliminationOrder(phase, matches).forEach(place);
      continue;
    }
    // Poules / suisse / FFA : par rang, chaque rang regroupant les poules (1ers, puis 2es…).
    const groups = [...new Set(own.map((m) => m.group))];
    const tables = groups.map((group) => groupStandings(phase, matches, group, participants) ?? []);
    const maxRank = Math.max(0, ...tables.map((table) => table.length));
    for (let rank = 1; rank <= maxRank; rank++) {
      const rows = tables
        .map((table) => table.find((row) => row.rank === rank))
        .filter((row): row is StandingRow => !!row)
        .sort((a, b) => b.points - a.points);
      for (const row of rows) place([row.participantId]);
    }
  }
  return placements;
}
