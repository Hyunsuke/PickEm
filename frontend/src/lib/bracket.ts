// Mise en forme des matchs pour l'affichage (fonctions pures, testées dans bracket.test.ts).
import type { Match, Phase } from './types';

export interface BracketRound {
  round: number;
  name: string;
  matches: Match[];
}

export interface BracketSection {
  title: string;
  rounds: BracketRound[];
}

const byPosition = (a: Match, b: Match) => (a.position ?? 0) - (b.position ?? 0);

function roundsOf(matches: Match[], order: (a: number, b: number) => number): BracketRound[] {
  return [...new Set(matches.map((m) => m.round))].sort(order).map((round) => {
    const inRound = matches.filter((m) => m.round === round).sort(byPosition);
    return { round, name: inRound[0]?.roundName ?? `Tour ${round}`, matches: inRound };
  });
}

/**
 * Colonnes d'un arbre à élimination. En double élimination : tableau principal,
 * tableau des perdants (tours négatifs), puis grande finale (les 2 derniers tours positifs
 * qui suivent la finale du haut). Les revanches non jouées sont retirées.
 */
export function bracketSections(phase: Phase, matches: Match[]): BracketSection[] {
  const own = matches.filter((m) => m.phaseId === phase.id && !m.skipped);
  if (phase.format !== 'double_elimination') {
    return [{ title: 'Arbre', rounds: roundsOf(own, (a, b) => a - b) }];
  }
  const finals = own.filter((m) => m.round > 0 && m.roundName.startsWith('Grande finale'));
  const upper = own.filter((m) => m.round > 0 && !finals.includes(m));
  const lower = own.filter((m) => m.round < 0);
  return [
    { title: 'Tableau principal', rounds: roundsOf(upper, (a, b) => a - b) },
    { title: 'Tableau des perdants', rounds: roundsOf(lower, (a, b) => b - a) },
    { title: 'Grande finale', rounds: roundsOf(finals, (a, b) => a - b) },
  ].filter((section) => section.rounds.length > 0);
}

/** Le match suivant du vainqueur, d'après la source des places (absente des tournois importés). */
const feeds = (from: Match, to: Match | undefined) =>
  !!to?.slots.some((s) => s.source?.type === 'winner' && s.source.matchId === from.id);

/**
 * Trait entre un match et le tour suivant : « pair » (deux matchs vers un seul), « straight »
 * (un vers un) ou null quand le lien n'est pas connu : on ne dessine jamais un lien deviné.
 */
export function linkOf(round: BracketRound, next: BracketRound | undefined) {
  if (!next) return null;
  const all = (target: (i: number) => number) =>
    round.matches.every((m, i) => feeds(m, next.matches[target(i)]));
  if (round.matches.length === 2 * next.matches.length && all((i) => Math.floor(i / 2)))
    return 'pair';
  if (round.matches.length === next.matches.length && all((i) => i)) return 'straight';
  return null;
}

/** Numéro de chaque match, dans l'ordre de lecture de l'arbre (tableau, tour, position). */
export function matchNumbers(sections: BracketSection[]) {
  const ordered = sections.flatMap((s) => s.rounds.flatMap((r) => r.matches));
  return new Map(ordered.map((match, i) => [match.id, i + 1]));
}

/** Nom affiché dans une place : le participant, ou d'où il viendra (« Vainqueur du match 3 »). */
export function slotName(
  slot: Match['slots'][number],
  numbers: Map<string, number>,
  nameOf: (id: string | null) => string,
) {
  const { source } = slot;
  if (slot.participantId || !source?.matchId) return nameOf(slot.participantId);
  const number = numbers.get(source.matchId);
  if (!number) return nameOf(null);
  return `${source.type === 'winner' ? 'Vainqueur' : 'Perdant'} du match ${number}`;
}

/**
 * Un match de l'arbre en une phrase, pour les lecteurs d'écran : tout ce que montre le dessin,
 * y compris le trait vers la suite. Ex. « Match 1 : Alpha 2 – 1 Beta, vainqueur : Alpha.
 * Suite : match 5, Demi-finales. »
 */
export function describeInBracket(
  match: Match,
  matches: Match[],
  numbers: Map<string, number>,
  nameOf: (id: string | null) => string,
) {
  // Les places encore vides reçoivent un identifiant provisoire, traduit par slotName.
  const pending = new Map<string, string>();
  const slots = match.slots.map((slot, i) => {
    if (slot.participantId) return slot;
    pending.set(`place-${i}`, slotName(slot, numbers, nameOf));
    return { ...slot, participantId: match.bye ? null : `place-${i}` };
  });
  const text = describeMatch({ ...match, slots }, (id) => pending.get(id ?? '') ?? nameOf(id));
  const next = matches.find((m) => !m.skipped && feeds(match, m));
  const after = next && numbers.has(next.id);
  return (
    `Match ${numbers.get(match.id)} : ${text}.` +
    (after ? ` Suite : match ${numbers.get(next.id)}, ${next.roundName}.` : '')
  );
}

export const isElimination = (phase: Phase) =>
  phase.format === 'single_elimination' || phase.format === 'double_elimination';

/**
 * Résultat d'un match écrit en toutes lettres (l'information ne passe jamais que par la couleur).
 * Ex. « Alpha 2 – 1 Beta, vainqueur : Alpha ».
 */
export function describeMatch(match: Match, nameOf: (id: string | null) => string) {
  if (match.bye) {
    return match.winnerId
      ? `${nameOf(match.winnerId)} qualifié d’office (exempt)`
      : 'Match sans participant';
  }
  const ffa = match.slots.length > 2 || match.slots.some((s) => s.placement != null);
  let text: string;
  if (ffa && match.status === 'finished') {
    text = [...match.slots]
      .sort((a, b) => (a.placement ?? 99) - (b.placement ?? 99))
      .map((s) => `${s.placement ?? '?'}. ${nameOf(s.participantId)}`)
      .join(', ');
  } else if (ffa) {
    text = match.slots.map((s) => nameOf(s.participantId)).join(', ');
  } else {
    const [a, b] = match.slots;
    const score =
      match.status === 'finished' && a?.score != null && b?.score != null
        ? ` ${a.score} – ${b.score} `
        : ' contre ';
    text = `${nameOf(a?.participantId ?? null)}${score}${nameOf(b?.participantId ?? null)}`;
  }
  const details: string[] = [];
  if (match.status === 'finished') {
    details.push(match.winnerId ? `vainqueur : ${nameOf(match.winnerId)}` : 'match nul');
    if (match.forfeit) details.push('par forfait');
  } else if (match.status === 'ongoing') {
    details.push('en cours');
  }
  if (match.dispute?.status === 'open') details.push('litige en cours');
  return details.length ? `${text}, ${details.join(', ')}` : text;
}

/** Matchs dans lesquels joue ce participant, du plus récent au plus ancien tour. */
export const matchesOf = (matches: Match[], participantId: string) =>
  matches.filter((m) => !m.bye && m.slots.some((s) => s.participantId === participantId));
