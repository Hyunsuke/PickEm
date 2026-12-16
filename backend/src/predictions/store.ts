// Pronostics dans Firestore : répartition du public, points, historique et classements.
// Les calculs viennent du moteur pur de ce dossier (scoring.ts, standings.ts, crowd.ts).
//
// Stockage :
// - predictions/{tournamentId}_{userId}_{matchId} : un pronostic (chacun lit les siens) ;
// - tournaments/{id}/crowd/{matchId} : répartition du public sur un match (public) ;
// - tournaments/{id}/live/standings : classement du tournoi, pronostics + Pick'em (public) ;
// - leaderboard/general : classement général, tous tournois confondus (public) ;
// - pointsHistory/{id} : points modifiés par une correction de score (chacun lit les siennes).

import { db } from '../firebase.js';
import { chunkedBatch, loadTournament, tournamentRef } from '../tournaments/store.js';
import { toDate } from '../validation.js';
import { crowdSplit } from './crowd.js';
import { DEFAULT_RULES } from './rules.js';
import { scoreAll } from './scoring.js';
import { computeStandings, rankRows, type StandingRow } from './standings.js';
import type {
  ExactScore,
  MatchPrediction,
  MatchResult,
  Outcome,
  PhaseFormat,
  PredictionResult,
  ScoringRules,
} from './types.js';

export interface PredictionDoc {
  tournamentId: string;
  userId: string;
  matchId: string;
  winnerId: string;
  score: ExactScore | null;
  createdAt: Date;
  updatedAt: Date;
  outcome: Outcome;
  points: number;
  exact: boolean;
}

export const predictionRef = (tournamentId: string, userId: string, matchId: string) =>
  db.collection('predictions').doc(`${tournamentId}_${userId}_${matchId}`);

/** Barème du tournoi (champ `scoring`), ou celui par défaut. */
export const rulesOf = (data: { scoring?: Partial<ScoringRules> | null }): ScoringRules => ({
  ...DEFAULT_RULES,
  ...(data.scoring ?? {}),
});

/** Un match Firestore, dans la forme lue par le moteur de points. */
export const toMatchResult = (match: Record<string, unknown> & { id: string }): MatchResult => ({
  id: match.id,
  phaseId: String(match.phaseId),
  round: Number(match.round),
  status: match.status as MatchResult['status'],
  startAt: toDate(match.startAt),
  slots: match.slots as MatchResult['slots'],
  winnerId: (match.winnerId as string | null) ?? null,
  forfeit: !!match.forfeit,
});

// ---------- Répartition du public ----------

/** Recalcule la répartition du public sur un match. */
export async function refreshCrowd(tournamentId: string, matchId: string) {
  const snapshot = await db
    .collection('predictions')
    .where('tournamentId', '==', tournamentId)
    .where('matchId', '==', matchId)
    .get();
  const predictions = snapshot.docs.map((doc) => doc.data() as MatchPrediction);
  await tournamentRef(tournamentId)
    .collection('crowd')
    .doc(matchId)
    .set({
      shares: crowdSplit(predictions, matchId),
      total: predictions.length,
      updatedAt: new Date(),
    });
}

// Quand des milliers de spectateurs votent en même temps, on ne recalcule pas la répartition
// à chaque vote : au plus une fois par seconde et par match (le dernier vote est toujours compté).
const CROWD_DELAY_MS = 1000;
const scheduled = new Map<string, Promise<void>>();

export function scheduleCrowd(tournamentId: string, matchId: string) {
  const key = `${tournamentId}/${matchId}`;
  if (scheduled.has(key)) return;
  const run = new Promise<void>((resolve) => setTimeout(resolve, CROWD_DELAY_MS))
    .then(() => {
      scheduled.delete(key);
      return refreshCrowd(tournamentId, matchId);
    })
    .catch((error) => console.error(`Répartition du public impossible : ${error.message}`));
  scheduled.set(key, run);
}

/** Attend les répartitions en cours (tests, fin de simulation). */
export async function flushCrowd() {
  await Promise.all(scheduled.values());
}

// ---------- Points, historique et classements ----------

/** Pseudos publics de ces comptes (jamais l'e-mail). */
async function displayNames(userIds: string[]) {
  // Lectures en parallèle : une vingtaine de profils au plus.
  const profiles = await Promise.all(userIds.map((uid) => db.collection('users').doc(uid).get()));
  return new Map(
    userIds.map((uid, i) => [
      uid,
      String(profiles[i]!.data()?.displayName ?? `Joueur ${uid.slice(0, 6)}`),
    ]),
  );
}

/** Les réponses aux Pick'em d'un tournoi, dans la forme du moteur de points. */
async function pickemResults(tournamentId: string): Promise<PredictionResult[]> {
  const answers = await db
    .collection('pickemAnswers')
    .where('tournamentId', '==', tournamentId)
    .get();
  return answers.docs.map((doc) => {
    const a = doc.data();
    return {
      predictionId: `pickem:${doc.id}`,
      userId: String(a.userId),
      points: Number(a.points ?? 0),
      picks: [
        {
          matchId: String(a.questionId),
          outcome: a.outcome,
          points: Number(a.points ?? 0),
          exact: false,
        },
      ],
    };
  });
}

const TOP = 20;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Note tous les pronostics d'un tournoi à partir des résultats actuels (recalcul complet :
 * une correction de score met donc tout à jour en cascade), garde la trace des points
 * modifiés par une correction, puis met à jour le classement du tournoi et le général.
 * Appelée par onResultsChanged, après les Pick'em.
 */
export async function resolvePredictions(tournamentId: string) {
  // Trois lectures indépendantes, en parallèle.
  const [tournament, snapshot, pickems] = await Promise.all([
    loadTournament(tournamentId),
    db.collection('predictions').where('tournamentId', '==', tournamentId).get(),
    pickemResults(tournamentId),
  ]);
  const stored = snapshot.docs.map((doc) => ({
    id: doc.id,
    ref: doc.ref,
    ...(doc.data() as PredictionDoc),
  }));

  const results = scoreAll(
    stored.map((p) => ({
      id: p.id,
      userId: p.userId,
      kind: 'match',
      matchId: p.matchId,
      winnerId: p.winnerId,
      score: p.score,
    })),
    {
      matches: new Map(tournament.matches.map((m) => [m.id, toMatchResult(m as never)])),
      phaseFormats: Object.fromEntries(
        tournament.phases.map((p) => [p.id, p.format as PhaseFormat]),
      ),
      rules: rulesOf(tournament.data as { scoring?: ScoringRules }),
    },
  );

  const batch = chunkedBatch();
  stored.forEach((prediction, index) => {
    const pick = results[index]!.picks[0]!;
    if (
      prediction.outcome === pick.outcome &&
      prediction.points === pick.points &&
      prediction.exact === pick.exact
    )
      return;
    batch.set(
      prediction.ref,
      { outcome: pick.outcome, points: pick.points, exact: pick.exact },
      { merge: true },
    );
    // Un pronostic déjà noté qui change de points : c'est une correction de score.
    if (prediction.outcome !== 'pending' && prediction.points !== pick.points) {
      batch.set(db.collection('pointsHistory').doc(), {
        userId: prediction.userId,
        tournamentId,
        predictionId: prediction.id,
        matchId: prediction.matchId,
        before: prediction.points,
        after: pick.points,
        reason: 'Résultat du match corrigé',
        at: new Date(),
      });
    }
  });
  await batch.commit();

  await refreshStandings(tournamentId, [...results, ...pickems]);
}

/** Classement du tournoi (pronostics + Pick'em), puis classement général. */
async function refreshStandings(tournamentId: string, results: PredictionResult[]) {
  const rows = computeStandings(results);
  const ref = tournamentRef(tournamentId).collection('live').doc('standings');
  const previous = (await ref.get()).data();
  const totals = Object.fromEntries(rows.map(({ userId, rank: _rank, ...row }) => [userId, row]));
  // Rien à écrire si rien n'a changé (ou si personne n'a encore pronostiqué).
  if (previous ? same(previous.totals, totals) : rows.length === 0) return;

  const names = await displayNames(rows.slice(0, TOP).map((r) => r.userId));
  await ref.set({
    rows: rows.slice(0, TOP).map((r) => ({ ...r, name: names.get(r.userId)! })),
    totals,
    players: rows.length,
    updatedAt: new Date(),
  });
  await refreshGeneral();
}

/** Classement général : somme des points de chaque utilisateur sur tous les tournois. */
async function refreshGeneral() {
  const tournaments = await db.collection('tournaments').get();
  const all = await Promise.all(
    tournaments.docs.map((t) => tournamentRef(t.id).collection('live').doc('standings').get()),
  );
  const sums = new Map<string, Omit<StandingRow, 'rank'>>();
  for (const standings of all) {
    const totals = (standings.data()?.totals ?? {}) as Record<
      string,
      Omit<StandingRow, 'rank' | 'userId'>
    >;
    for (const [userId, row] of Object.entries(totals)) {
      const sum = sums.get(userId) ?? { userId, points: 0, correct: 0, exact: 0, wrong: 0 };
      sum.points += row.points;
      sum.correct += row.correct;
      sum.exact += row.exact;
      sum.wrong += row.wrong;
      sums.set(userId, sum);
    }
  }
  // Même tri et mêmes égalités que le classement d'un tournoi.
  const rows = rankRows([...sums.values()]).slice(0, TOP);
  const names = await displayNames(rows.map((r) => r.userId));
  await db
    .collection('leaderboard')
    .doc('general')
    .set({
      rows: rows.map((r) => ({ ...r, name: names.get(r.userId)! })),
      players: sums.size,
      updatedAt: new Date(),
    });
}
