import { roundMultiplier } from './rules.js';
import type {
  ExactScore,
  MatchResult,
  PhaseFormat,
  PickResult,
  Prediction,
  PredictionResult,
  ScoringRules,
} from './types.js';

/** Tout ce qu'il faut pour noter les pronostics d'un tournoi. */
export interface ScoringContext {
  matches: Map<string, MatchResult>;
  /** phaseId → format, pour savoir si les points montent à chaque tour. */
  phaseFormats: Record<string, PhaseFormat>;
  rules: ScoringRules;
}

/**
 * Note les pronostics à partir des résultats ACTUELS des matchs.
 *
 * Le calcul repart toujours de zéro : mêmes entrées = mêmes points. Le recalcul en cascade
 * (score corrigé après un litige ou une synchronisation) consiste donc simplement à relancer
 * cette fonction, puis à comparer avec l'ancien résultat grâce à `diffResults`.
 */
export function scoreAll(predictions: Prediction[], ctx: ScoringContext): PredictionResult[] {
  return predictions.map((prediction) => scorePrediction(prediction, ctx));
}

export function scorePrediction(prediction: Prediction, ctx: ScoringContext): PredictionResult {
  const picks =
    prediction.kind === 'match'
      ? [
          scorePick(
            prediction.matchId,
            prediction.winnerId,
            prediction.score,
            ctx.rules.winnerPoints,
            ctx,
          ),
        ]
      : Object.entries(prediction.picks).map(([matchId, winnerId]) =>
          scoreBracketPick(matchId, winnerId, ctx),
        );

  return {
    predictionId: prediction.id,
    userId: prediction.userId,
    points: picks.reduce((sum, pick) => sum + pick.points, 0),
    picks,
  };
}

/**
 * Un choix dans un arbre complet. Un match d'arbre terminé sans vainqueur n'a pas été joué
 * (revanche de grande finale inutile) : le choix est annulé.
 */
export function scoreBracketPick(
  matchId: string,
  winnerId: string,
  ctx: ScoringContext,
): PickResult {
  const match = ctx.matches.get(matchId);
  if (match?.status === 'finished' && match.winnerId === null) {
    return { matchId, outcome: 'void', points: 0, exact: false };
  }
  return scorePick(matchId, winnerId, null, ctx.rules.bracketPoints, ctx);
}

function scorePick(
  matchId: string,
  predictedWinnerId: string,
  predictedScore: ExactScore | null,
  basePoints: number,
  ctx: ScoringContext,
): PickResult {
  const match = ctx.matches.get(matchId);
  const none = (outcome: PickResult['outcome']): PickResult => ({
    matchId,
    outcome,
    points: 0,
    exact: false,
  });

  // Match supprimé (tournoi réimporté…) ou forfait : le pronostic est annulé, personne ne perd rien.
  if (!match || match.forfeit) return none('void');
  if (match.status !== 'finished') return none('pending');
  // Match nul (poules) : un pronostic de vainqueur est faux.
  if (match.winnerId !== predictedWinnerId) return none('wrong');

  const multiplier = roundMultiplier(match, ctx.phaseFormats[match.phaseId], ctx.rules);
  const exact = predictedScore !== null && isExactScore(match, predictedScore);
  const points = Math.round((basePoints + (exact ? ctx.rules.exactScoreBonus : 0)) * multiplier);

  return { matchId, outcome: 'correct', points, exact };
}

/** Le score exact n'a de sens qu'en duel : les manches du vainqueur et du perdant doivent correspondre. */
function isExactScore(match: MatchResult, predicted: ExactScore): boolean {
  if (match.slots.length !== 2) return false;
  const winner = match.slots.find((slot) => slot.participantId === match.winnerId);
  const loser = match.slots.find((slot) => slot.participantId !== match.winnerId);
  return winner?.score === predicted.winner && loser?.score === predicted.loser;
}

/** Une ligne de l'historique des points : un pronostic dont les points ont changé. */
export interface PointsChange {
  predictionId: string;
  userId: string;
  before: number;
  after: number;
}

/**
 * Compare deux calculs (avant et après une correction de score) et renvoie les pronostics
 * dont les points ont changé. Ces lignes alimentent l'historique demandé pour le recalcul en cascade.
 */
export function diffResults(
  previous: PredictionResult[],
  next: PredictionResult[],
): PointsChange[] {
  const before = new Map(previous.map((result) => [result.predictionId, result]));
  const changes: PointsChange[] = [];

  for (const result of next) {
    const old = before.get(result.predictionId);
    before.delete(result.predictionId);
    if ((old?.points ?? 0) !== result.points) {
      changes.push({
        predictionId: result.predictionId,
        userId: result.userId,
        before: old?.points ?? 0,
        after: result.points,
      });
    }
  }

  // Pronostics disparus (supprimés) : leurs points retombent à 0.
  for (const old of before.values()) {
    if (old.points !== 0) {
      changes.push({
        predictionId: old.predictionId,
        userId: old.userId,
        before: old.points,
        after: 0,
      });
    }
  }

  return changes;
}
