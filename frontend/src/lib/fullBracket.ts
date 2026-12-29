// Arbre complet : suit les vainqueurs choisis d'un tour à l'autre, pour remplir l'arbre à
// l'écran. Même fonction que l'API (backend/src/predictions/bracket.ts), qui revérifie tout.
import { isElimination } from './bracket.ts';
import type { Match, Phase, Tournament } from './types';

export type PredictionMode = 'match' | 'bracket' | 'both';

export const MODE_LABELS: Record<PredictionMode, string> = {
  match: 'Match par match',
  bracket: 'Arbre complet, avant le début de la phase',
  both: 'Les deux',
};

/** Mode d'une phase : le sien, sinon celui du tournoi. Sans arbre, toujours match par match. */
export function modeOf(tournament: Pick<Tournament, 'predictions'>, phase: Phase): PredictionMode {
  if (!isElimination(phase)) return 'match';
  return tournament.predictions?.phases?.[phase.id] ?? tournament.predictions?.mode ?? 'match';
}

export interface BracketStep {
  match: Match;
  /** null = place vide (exempt), undefined = pas encore choisi. */
  slots: (string | null | undefined)[];
  winnerId: string | null | undefined;
  /** Les deux participants sont connus : il faut choisir un vainqueur. */
  toPick: boolean;
}

export function walkBracket(matches: Match[], picks: Record<string, string>): BracketStep[] {
  const byId = new Map(matches.map((match) => [match.id, match]));
  const steps = new Map<string, BracketStep>();

  const visit = (match: Match): BracketStep => {
    const known = steps.get(match.id);
    if (known) return known;

    const slots = match.slots.map(({ participantId, source }) => {
      const from = source?.matchId ? byId.get(source.matchId) : undefined;
      if (!from) return participantId;
      const step = visit(from);
      if (step.winnerId === undefined) return undefined;
      if (source!.type === 'winner') return step.winnerId;
      return step.slots.find((id) => id && id !== step.winnerId) ?? null;
    });

    let winnerId: BracketStep['winnerId'];
    let toPick = false;
    const present = slots.filter((id): id is string => !!id);
    const final = match.resetOf ? byId.get(match.resetOf) : undefined;
    const finalStep = final && visit(final);
    if (slots.includes(undefined)) winnerId = undefined;
    // Revanche de grande finale : seulement si le finaliste venu du bas gagne la première.
    else if (finalStep && finalStep.winnerId === finalStep.slots[0]) winnerId = null;
    else if (present.length < 2) winnerId = present[0] ?? null;
    else {
      toPick = true;
      winnerId = present.includes(picks[match.id]!) ? picks[match.id] : undefined;
    }

    const step = { match, slots, winnerId, toPick };
    steps.set(match.id, step);
    return step;
  };

  return [...matches]
    .sort((a, b) => a.round - b.round || (a.position ?? 0) - (b.position ?? 0))
    .map(visit);
}

/** Tours dans l'ordre où on les remplit : tableau principal, perdants, puis grande finale. */
export function stepsByRound(steps: BracketStep[]) {
  const isFinal = (step: BracketStep) => step.match.roundName.startsWith('Grande finale');
  const rank = (step: BracketStep) =>
    isFinal(step)
      ? 1000 + step.match.round
      : step.match.round < 0
        ? 100 - step.match.round
        : step.match.round;
  const rounds = new Map<number, { name: string; steps: BracketStep[] }>();
  for (const step of steps) {
    const key = rank(step);
    const round = rounds.get(key) ?? { name: step.match.roundName, steps: [] };
    round.steps.push(step);
    rounds.set(key, round);
  }
  return [...rounds.entries()].sort(([a], [b]) => a - b).map(([, round]) => round);
}

/** Les participants d'une phase sont tous connus (qualifiés compris) et aucun match n'a commencé. */
export function bracketOpen(matches: Match[], now: number) {
  const played = matches.filter((match) => !match.bye);
  return (
    played.length > 0 &&
    played.every(
      (match) =>
        match.status === 'upcoming' &&
        (!match.startAt || match.startAt.toMillis() > now) &&
        match.slots.every((slot) => slot.source?.type !== 'qualified' || slot.participantId),
    )
  );
}
