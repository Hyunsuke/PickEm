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
