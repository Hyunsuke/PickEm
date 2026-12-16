import type { MatchPrediction, MatchResult } from '../../src/predictions/types.js';

/** Un duel Kestrel contre Brume ; chaque test ne précise que ce qui change. */
export function match(overrides: Partial<MatchResult> = {}): MatchResult {
  return {
    id: 'm1',
    phaseId: 'final',
    round: 1,
    status: 'upcoming',
    startAt: new Date('2027-01-20T20:00:00Z'),
    slots: [
      { participantId: 'kestrel', score: null },
      { participantId: 'brume', score: null },
    ],
    winnerId: null,
    forfeit: false,
    ...overrides,
  };
}

/** Le même duel, terminé sur le score donné (vu de Kestrel). */
export function finished(kestrel: number, brume: number, overrides: Partial<MatchResult> = {}) {
  return match({
    status: 'finished',
    slots: [
      { participantId: 'kestrel', score: kestrel },
      { participantId: 'brume', score: brume },
    ],
    winnerId: kestrel > brume ? 'kestrel' : brume > kestrel ? 'brume' : null,
    ...overrides,
  });
}

export function pick(
  userId: string,
  winnerId: string,
  score: MatchPrediction['score'] = null,
  matchId = 'm1',
): MatchPrediction {
  return { id: `${userId}-${matchId}`, userId, kind: 'match', matchId, winnerId, score };
}
