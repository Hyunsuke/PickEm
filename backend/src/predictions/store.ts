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
import { rankRows, type StandingRow } from './standings.js';
import type {
  ExactScore,
  MatchPrediction,
  MatchResult,
  Outcome,
  PhaseFormat,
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

type Totals = Record<string, Omit<StandingRow, 'rank' | 'userId'>>;

/** Ajoute (sign = 1) ou retire (sign = -1) le résultat d'une réponse aux totaux d'un utilisateur. */
function adjust(
  totals: Totals,
  userId: string,
  result: { outcome?: Outcome; points?: number; exact?: boolean },
  sign: 1 | -1,
) {
  const row = (totals[userId] ??= { points: 0, correct: 0, exact: 0, wrong: 0 });
  row.points += sign * (result.points ?? 0);
  if (result.outcome === 'correct') row.correct += sign;
  if (result.outcome === 'wrong') row.wrong += sign;
  if (result.exact) row.exact += sign;
}

/** Totaux des Pick'em d'un tournoi (ils ne rapportent des points qu'une fois le tournoi terminé). */
async function pickemTotals(tournamentId: string): Promise<Totals> {
  const answers = await db
    .collection('pickemAnswers')
    .where('tournamentId', '==', tournamentId)
    .get();
  const totals: Totals = {};
  for (const doc of answers.docs) {
    const answer = doc.data() as { userId: string; outcome: Outcome; points: number };
    adjust(totals, answer.userId, answer, 1);
  }
  return totals;
}

/** Pronostics de ces matchs (Firestore limite `in` à 30 valeurs : une requête par tranche). */
async function predictionsOf(tournamentId: string, matchIds: string[]) {
  const chunks = Array.from({ length: Math.ceil(matchIds.length / 30) }, (_, i) =>
    matchIds.slice(i * 30, i * 30 + 30),
  );
  const snapshots = await Promise.all(
    chunks.map((ids) =>
      db
        .collection('predictions')
        .where('tournamentId', '==', tournamentId)
        .where('matchId', 'in', ids)
        .get(),
    ),
  );
  return snapshots.flatMap((snapshot) =>
    snapshot.docs.map((doc) => ({ id: doc.id, ref: doc.ref, ...(doc.data() as PredictionDoc) })),
  );
}

const TOP = 20;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const standingsRef = (tournamentId: string) =>
  tournamentRef(tournamentId).collection('live').doc('standings');

/**
 * Note les pronostics d'un tournoi à partir des résultats actuels, garde la trace des points
 * modifiés par une correction, puis met à jour le classement du tournoi et le général.
 * Appelée par onResultsChanged, après les Pick'em.
 *
 * Pour limiter les lectures (quota Firestore), seuls les pronostics des matchs qui ont changé
 * sont relus : chaque match a une « signature » (statut, vainqueur, scores, barème) gardée
 * dans le classement, et les totaux sont mis à jour par différence. Un changement de barème
 * change toutes les signatures : tout est alors renoté.
 */
export async function resolvePredictions(tournamentId: string) {
  const [tournament, snapshot] = await Promise.all([
    loadTournament(tournamentId),
    standingsRef(tournamentId).get(),
  ]);
  const previous = (snapshot.data() ?? {}) as {
    scored?: Record<string, string>;
    predictionTotals?: Totals;
    pickemTotals?: Totals;
    totals?: Totals;
  };
  const scored = previous.scored ?? {};
  const rules = rulesOf(tournament.data as { scoring?: ScoringRules });
  const phaseFormats = Object.fromEntries(
    tournament.phases.map((p) => [p.id, p.format as PhaseFormat]),
  );
  const matches = new Map(tournament.matches.map((m) => [m.id, toMatchResult(m as never)]));
  const signatures = Object.fromEntries(
    [...matches].map(([id, m]) => [
      id,
      JSON.stringify([
        m.status,
        m.winnerId,
        m.forfeit,
        m.slots,
        m.round,
        phaseFormats[m.phaseId],
        rules,
      ]),
    ]),
  );
  // Matchs modifiés, ajoutés ou supprimés depuis la dernière notation.
  const changed = [...new Set([...Object.keys(signatures), ...Object.keys(scored)])].filter(
    (id) => signatures[id] !== scored[id],
  );

  const stored = await predictionsOf(tournamentId, changed);
  const results = scoreAll(
    stored.map((p) => ({
      id: p.id,
      userId: p.userId,
      kind: 'match',
      matchId: p.matchId,
      winnerId: p.winnerId,
      score: p.score,
    })),
    { matches, phaseFormats, rules },
  );

  const predictionTotals: Totals = structuredClone(previous.predictionTotals ?? {});
  const batch = chunkedBatch();
  stored.forEach((prediction, index) => {
    const pick = results[index]!.picks[0]!;
    // Les totaux comptent déjà ce pronostic si son match avait été noté : on retire l'ancien
    // résultat avant d'ajouter le nouveau.
    if (scored[prediction.matchId] !== undefined)
      adjust(predictionTotals, prediction.userId, prediction, -1);
    adjust(predictionTotals, prediction.userId, pick, 1);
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

  const pickems = tournament.data.status === 'finished' ? await pickemTotals(tournamentId) : {};
  await refreshStandings(tournamentId, previous, {
    scored: signatures,
    predictionTotals,
    pickemTotals: pickems,
  });
}

/** Classement du tournoi (pronostics + Pick'em), puis classement général s'il a changé. */
async function refreshStandings(
  tournamentId: string,
  previous: { scored?: Record<string, string>; totals?: Totals },
  next: { scored: Record<string, string>; predictionTotals: Totals; pickemTotals: Totals },
) {
  const totals: Totals = structuredClone(next.predictionTotals);
  for (const [userId, row] of Object.entries(next.pickemTotals)) {
    adjust(totals, userId, { points: row.points }, 1);
    totals[userId]!.correct += row.correct;
    totals[userId]!.wrong += row.wrong;
  }
  const rows = rankRows(Object.entries(totals).map(([userId, row]) => ({ userId, ...row })));
  const totalsChanged = !same(previous.totals ?? {}, totals);
  // Rien à écrire si rien n'a changé, ou si personne n'a encore pronostiqué.
  if (!totalsChanged && same(previous.scored ?? {}, next.scored)) return;
  if (!previous.totals && rows.length === 0) return;

  const names = await displayNames(rows.slice(0, TOP).map((r) => r.userId));
  await standingsRef(tournamentId).set({
    rows: rows.slice(0, TOP).map((r) => ({ ...r, name: names.get(r.userId)! })),
    totals,
    ...next,
    players: rows.length,
    updatedAt: new Date(),
  });
  if (totalsChanged) await refreshGeneral();
}

/** Classement général : somme des points de chaque utilisateur sur tous les tournois. */
export async function refreshGeneral() {
  const tournaments = await db.collection('tournaments').get();
  // Les modèles et les tournois pas encore commencés n'ont pas de points : on ne les lit pas.
  const scored = tournaments.docs.filter(
    (t) => !t.data().isTemplate && t.data().status !== 'upcoming',
  );
  const all = await Promise.all(
    scored.map((t) => tournamentRef(t.id).collection('live').doc('standings').get()),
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
