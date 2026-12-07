import type { MatchPrediction } from './types.js';

export interface CrowdShare {
  participantId: string;
  votes: number;
  /** Pourcentage entier ; la somme fait toujours 100 (« 72 % voient l'équipe A gagner »). */
  percent: number;
}

/**
 * Répartition du public sur un match : combien de spectateurs voient chaque participant gagner.
 * Les arrondis sont répartis par la méthode du plus fort reste, pour que la somme affichée fasse 100 %.
 */
export function crowdSplit(predictions: MatchPrediction[], matchId: string): CrowdShare[] {
  const votes = new Map<string, number>();
  for (const prediction of predictions) {
    if (prediction.matchId !== matchId) continue;
    votes.set(prediction.winnerId, (votes.get(prediction.winnerId) ?? 0) + 1);
  }

  const total = [...votes.values()].reduce((sum, count) => sum + count, 0);
  if (total === 0) return [];

  const shares = [...votes.entries()].map(([participantId, count]) => {
    const exact = (count / total) * 100;
    return { participantId, votes: count, percent: Math.floor(exact), remainder: exact % 1 };
  });

  let missing = 100 - shares.reduce((sum, share) => sum + share.percent, 0);
  for (const share of [...shares].sort((a, b) => b.remainder - a.remainder)) {
    if (missing === 0) break;
    share.percent += 1;
    missing -= 1;
  }

  return shares
    .map(({ participantId, votes: count, percent }) => ({ participantId, votes: count, percent }))
    .sort((a, b) => b.votes - a.votes || a.participantId.localeCompare(b.participantId));
}
