// Outils pour tester le moteur : créer des participants, jouer des matchs, tout jouer.

import {
  DEFAULT_SETTINGS,
  directEntrants,
  generatePhase,
  resolveTournament,
  type EngineFormat,
  type EngineMatch,
  type EngineParticipant,
  type EnginePhase,
  type PhaseSettings,
} from '../../src/tournaments/engine/index.js';

/** p1…pn, seed = numéro (p1 est le meilleur). */
export const players = (count: number): EngineParticipant[] =>
  Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, seed: i + 1, disqualified: false }));

export const phase = (
  format: EngineFormat,
  settings: Partial<PhaseSettings> = {},
  id = 'ph1',
  order = 1,
): EnginePhase => ({
  id,
  name: id,
  order,
  format,
  settings: { ...DEFAULT_SETTINGS, seeding: 'manual', ...settings },
  qualification: null,
});

export const generate = (p: EnginePhase, participants: EngineParticipant[]) =>
  generatePhase(p, directEntrants(p, participants));

const seedOf = (id: string) => Number(id.slice(1));

/** Enregistre un résultat de duel : `winner` gagne `score` (ex. [2, 1] pour 2-1). */
export function report(match: EngineMatch, winner: string, score: [number, number] = [1, 0]) {
  match.status = 'finished';
  match.winnerId = winner;
  for (const slot of match.slots) {
    slot.score = slot.participantId === winner ? score[0] : score[1];
  }
}

/** Enregistre un résultat FFA : `ranking` = ids dans l'ordre d'arrivée. */
export function reportFfa(match: EngineMatch, ranking: string[]) {
  match.status = 'finished';
  match.winnerId = ranking[0] ?? null;
  for (const slot of match.slots) slot.placement = ranking.indexOf(slot.participantId!) + 1;
}

/**
 * Joue tout le tournoi. Par défaut le meilleur seed gagne ; `pick` permet de choisir.
 * Renvoie le dernier état résolu.
 */
export function playAll(
  phases: EnginePhase[],
  initial: EngineMatch[],
  participants: EngineParticipant[],
  pick: (match: EngineMatch, ids: string[]) => string = (_m, ids) =>
    [...ids].sort((a, b) => seedOf(a) - seedOf(b))[0]!,
) {
  let state = resolveTournament(phases, initial, participants);
  for (let guard = 0; guard < 500; guard++) {
    const playable = state.matches.find(
      (m) =>
        m.status !== 'finished' &&
        m.slots.every((s) => s.participantId !== null || s.source === null) &&
        m.slots.filter((s) => s.participantId).length >= 2,
    );
    if (!playable) return state;
    const ids = playable.slots.map((s) => s.participantId!).filter(Boolean);
    if (ids.length > 2) {
      reportFfa(
        playable,
        [...ids].sort((a, b) => seedOf(a) - seedOf(b)),
      );
    } else {
      report(playable, pick(playable, ids), [2, 1]);
    }
    state = resolveTournament(phases, state.matches, participants);
  }
  throw new Error('Le tournoi ne se termine pas');
}
