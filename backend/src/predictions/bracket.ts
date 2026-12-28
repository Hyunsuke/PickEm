// Arbre complet : suit les vainqueurs pronostiqués d'un tour à l'autre (fonction pure).
// Le web a la même fonction (frontend/src/lib/fullBracket.ts) pour remplir l'arbre à l'écran.

export interface BracketMatch {
  id: string;
  round: number;
  position?: number;
  slots: {
    participantId: string | null;
    source?: { type: string; matchId?: string } | null;
  }[];
  resetOf?: string | null;
}

export interface BracketStep<M extends BracketMatch = BracketMatch> {
  match: M;
  /** Affiche selon les choix faits. null = place vide (exempt), undefined = pas encore choisi. */
  slots: (string | null | undefined)[];
  winnerId: string | null | undefined;
  /** Les deux participants sont connus : il faut choisir un vainqueur. */
  toPick: boolean;
}

/**
 * Déroule l'arbre avec ces choix (matchId → vainqueur). Un exempt avance tout seul ; la revanche
 * de grande finale n'est à pronostiquer que si le finaliste venu du bas gagne la première.
 * Un choix qui n'est plus possible (l'affiche a changé) est ignoré.
 */
export function walkBracket<M extends BracketMatch>(
  matches: M[],
  picks: Record<string, string>,
): BracketStep<M>[] {
  const byId = new Map(matches.map((match) => [match.id, match]));
  const steps = new Map<string, BracketStep<M>>();

  const visit = (match: M): BracketStep<M> => {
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
