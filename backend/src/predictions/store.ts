// Pronostics dans Firestore : répartition du public, points, historique et classements.
// Les calculs viennent du moteur pur de ce dossier (scoring.ts, standings.ts, crowd.ts).
//
// Stockage :
// - predictions/{tournamentId}_{userId}_{matchId} : un pronostic (chacun lit les siens) ;
// - predictions/{tournamentId}_{userId}_bracket_{phaseId} : l'arbre complet d'une phase ;
// - tournaments/{id}/crowd/{matchId} : répartition du public sur un match (public) ;
// - tournaments/{id}/live/standings : classement du tournoi, pronostics + Pick'em (public) ;
// - leaderboard/general et leaderboard/season_{saison} : tous tournois confondus (public) ;
// - pointsHistory/{id} : points modifiés par une correction de score (chacun lit les siennes).

import { db } from '../firebase.js';
import {
  chunkedBatch,
  loadTournament,
  tournamentRef,
  type LoadedTournament,
} from '../tournaments/store.js';
import { oneAtATime } from '../oneAtATime.js';
import { publicName } from '../users/publicName.js';
import { toDate } from '../validation.js';
import { awardBadges, BADGES, type BadgeId } from './badges.js';
import { crowdSplit } from './crowd.js';
import { modeOf } from './modes.js';
import { DEFAULT_RULES } from './rules.js';
import { scoreAll, scoreBracketPick, type ScoringContext } from './scoring.js';
import { seasonOf } from './seasons.js';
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

// ---------- Arbres complets ----------

interface BracketDoc {
  id: string;
  userId: string;
  phaseId: string;
  picks: Record<string, string>;
  /** pending tant que la phase n'est pas finie : les points en direct sont dans le classement. */
  outcome: 'pending' | 'scored';
  points: number;
  correct: number;
  wrong: number;
}

const bracketRef = (tournamentId: string, userId: string, phaseId: string) =>
  db.collection('predictions').doc(`${tournamentId}_${userId}_bracket_${phaseId}`);

// Un arbre ne change plus après le début de sa phase. On garde donc ceux d'un tournoi en mémoire :
// sinon chaque résultat relirait l'arbre de tous les spectateurs (quota Firestore).
const bracketCache = new Map<string, Promise<BracketDoc[]>>();

function loadBrackets(tournamentId: string): Promise<BracketDoc[]> {
  const cached = bracketCache.get(tournamentId);
  if (cached) return cached;
  const loading = db
    .collection('predictions')
    .where('tournamentId', '==', tournamentId)
    .where('kind', '==', 'bracket')
    .get()
    .then((s) => s.docs.map((doc) => ({ ...(doc.data() as BracketDoc), id: doc.id })));
  bracketCache.set(tournamentId, loading);
  loading.catch(() => bracketCache.delete(tournamentId));
  return loading;
}

export async function saveBracket(
  tournamentId: string,
  userId: string,
  phaseId: string,
  picks: Record<string, string>,
) {
  await bracketRef(tournamentId, userId, phaseId).set({
    tournamentId,
    userId,
    kind: 'bracket',
    phaseId,
    picks,
    updatedAt: new Date(),
    outcome: 'pending',
    points: 0,
    correct: 0,
    wrong: 0,
  });
  bracketCache.delete(tournamentId);
}

/** Match tel qu'il était à la dernière notation, relu dans sa signature. */
function fromSignature(id: string, phaseId: string, signature: string) {
  const [status, winnerId, forfeit, slots, round, , rules] = JSON.parse(signature);
  const match: MatchResult = {
    id,
    phaseId,
    status,
    winnerId,
    forfeit,
    slots,
    round,
    startAt: null,
  };
  return { match, rules: rules as ScoringRules };
}

/**
 * Note les arbres complets. Tout est recalculé à chaque fois (rien à relire, voir bracketCache) ;
 * un arbre n'est réécrit qu'à la fin de sa phase, ou si une correction change ensuite ses points.
 */
async function scoreBrackets(
  tournamentId: string,
  brackets: BracketDoc[],
  ctx: ScoringContext,
  scored: Record<string, string>,
  changed: string[],
) {
  const totals: Totals = {};
  const perfect = new Set<string>();
  const batch = chunkedBatch();
  for (const bracket of brackets) {
    let [points, correct, wrong, pending] = [0, 0, 0, 0];
    for (const [matchId, winnerId] of Object.entries(bracket.picks)) {
      const pick = scoreBracketPick(matchId, winnerId, ctx);
      points += pick.points;
      if (pick.outcome === 'correct') correct++;
      if (pick.outcome === 'wrong') wrong++;
      if (pick.outcome === 'pending') pending++;
      adjust(totals, bracket.userId, pick, 1);

      // Match déjà noté, dont les points changent : correction de score.
      const signature = changed.includes(matchId) ? scored[matchId] : undefined;
      if (!signature) continue;
      const { match, rules } = fromSignature(matchId, bracket.phaseId, signature);
      if (match.status !== 'finished') continue;
      const matches = new Map([[matchId, match]]);
      const before = scoreBracketPick(matchId, winnerId, { ...ctx, matches, rules }).points;
      if (before === pick.points) continue;
      batch.set(db.collection('pointsHistory').doc(), {
        userId: bracket.userId,
        tournamentId,
        predictionId: bracket.id,
        matchId,
        before,
        after: pick.points,
        reason: 'Résultat du match corrigé',
        at: new Date(),
      });
    }
    const outcome = pending === 0 ? 'scored' : 'pending';
    if (outcome === 'scored' && wrong === 0 && correct > 0) perfect.add(bracket.userId);
    const next = { outcome, points, correct, wrong } as const;
    const written = bracket.outcome === 'scored' || outcome === 'scored';
    const { outcome: o, points: p, correct: c, wrong: w } = bracket;
    if (written && !same({ outcome: o, points: p, correct: c, wrong: w }, next)) {
      batch.set(bracketRef(tournamentId, bracket.userId, bracket.phaseId), next, { merge: true });
      Object.assign(bracket, next); // la copie en mémoire reste à jour
    }
  }
  await batch.commit();
  return { totals, perfect };
}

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

/** Un match importé a changé d'identifiant chez la source : ses pronostics le suivent. */
export async function movePredictions(tournamentId: string, fromId: string, toId: string) {
  const batch = chunkedBatch();
  const already = new Set((await predictionsOf(tournamentId, [toId])).map((p) => p.userId));
  for (const { id: _id, ref, ...prediction } of await predictionsOf(tournamentId, [fromId])) {
    // Déjà un pronostic sur le nouveau match : c'est le plus récent, on le garde.
    if (!already.has(prediction.userId)) {
      batch.set(predictionRef(tournamentId, prediction.userId, toId), {
        ...prediction,
        matchId: toId,
      });
    }
    batch.delete(ref);
  }
  const crowd = tournamentRef(tournamentId).collection('crowd');
  const shares = (await crowd.doc(fromId).get()).data();
  if (shares) {
    if (already.size === 0) batch.set(crowd.doc(toId), shares);
    batch.delete(crowd.doc(fromId));
  }
  // La signature suit aussi : sinon des points déjà comptés seraient comptés deux fois.
  const standings = (await standingsRef(tournamentId).get()).data();
  const { [fromId]: signature, ...scored } = (standings?.scored ?? {}) as Record<string, string>;
  if (signature !== undefined && already.size === 0) {
    batch.set(standingsRef(tournamentId), {
      ...standings,
      scored: { ...scored, [toId]: signature },
    });
  }
  await batch.commit();
}

/** Pseudos publics de ces comptes, lus en parallèle (une vingtaine au plus). */
const displayNames = async (userIds: string[]) =>
  new Map(await Promise.all(userIds.map(async (uid) => [uid, await publicName(uid)] as const)));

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

/** Ajoute des totaux déjà calculés (autre source de points, autre tournoi). */
function addTotals(totals: Totals, userId: string, row: Totals[string]) {
  const sum = (totals[userId] ??= { points: 0, correct: 0, exact: 0, wrong: 0 });
  sum.points += row.points;
  sum.correct += row.correct;
  sum.exact += row.exact;
  sum.wrong += row.wrong;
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
    badges?: Record<string, BadgeId[]>;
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

  const withBrackets = tournament.phases.some(
    (phase) => modeOf(tournament.data.predictions, phase) !== 'match',
  );
  const brackets = await scoreBrackets(
    tournamentId,
    withBrackets ? await loadBrackets(tournamentId) : [],
    { matches, phaseFormats, rules },
    scored,
    changed,
  );

  const finished = tournament.data.status === 'finished';
  if (finished) bracketCache.delete(tournamentId); // plus de résultat attendu : mémoire libérée
  const pickems = finished ? await pickemTotals(tournamentId) : {};
  await refreshStandings(
    tournamentId,
    previous,
    {
      scored: signatures,
      predictionTotals,
      bracketTotals: brackets.totals,
      pickemTotals: pickems,
    },
    // Les badges s'attribuent à la fin du tournoi.
    async (rows) =>
      finished
        ? awardBadges({
            rows,
            outcomes: await outcomesInOrder(tournament),
            perfectBrackets: brackets.perfect,
          })
        : {},
  );
}

/** Résultats des pronostics de chaque spectateur, dans l'ordre où les matchs se sont joués. */
async function outcomesInOrder(tournament: LoadedTournament) {
  const phaseOrder = new Map(tournament.phases.map((phase) => [phase.id, phase.order]));
  const playedAt = (match: Record<string, unknown>) =>
    +(toDate(match.resultAt) ?? toDate(match.startAt) ?? 0);
  const order = new Map(
    [...(tournament.matches as unknown as (Record<string, unknown> & { id: string })[])]
      .sort(
        (a, b) =>
          playedAt(a) - playedAt(b) ||
          (phaseOrder.get(String(a.phaseId)) ?? 0) - (phaseOrder.get(String(b.phaseId)) ?? 0) ||
          Math.abs(Number(a.round)) - Math.abs(Number(b.round)) ||
          a.id.localeCompare(b.id),
      )
      .map((match, index) => [match.id, index]),
  );
  const snapshot = await db
    .collection('predictions')
    .where('tournamentId', '==', tournament.id)
    .where('kind', '==', 'match')
    .get();
  const outcomes = new Map<string, Outcome[]>();
  const predictions = snapshot.docs.map((doc) => doc.data() as PredictionDoc);
  predictions.sort((a, b) => (order.get(a.matchId) ?? 0) - (order.get(b.matchId) ?? 0));
  for (const { userId, outcome } of predictions) {
    outcomes.set(userId, [...(outcomes.get(userId) ?? []), outcome]);
  }
  return outcomes;
}

/** Classement du tournoi (pronostics + Pick'em), puis classement général s'il a changé. */
async function refreshStandings(
  tournamentId: string,
  previous: {
    scored?: Record<string, string>;
    totals?: Totals;
    badges?: Record<string, BadgeId[]>;
  },
  next: {
    scored: Record<string, string>;
    predictionTotals: Totals;
    bracketTotals: Totals;
    pickemTotals: Totals;
  },
  badgesOf: (rows: StandingRow[]) => Promise<Record<string, BadgeId[]>>,
) {
  const totals: Totals = {};
  for (const part of [next.predictionTotals, next.bracketTotals, next.pickemTotals]) {
    for (const [userId, row] of Object.entries(part)) addTotals(totals, userId, row);
  }
  const rows = rankRows(Object.entries(totals).map(([userId, row]) => ({ userId, ...row })));
  const totalsChanged = !same(previous.totals ?? {}, totals);
  // Rien à écrire si rien n'a changé, ou si personne n'a encore pronostiqué.
  // (`badges` absent : classement écrit avant l'arrivée des badges, à compléter.)
  if (!totalsChanged && previous.badges && same(previous.scored ?? {}, next.scored)) return;
  if (!previous.totals && rows.length === 0) return;

  const badges = await badgesOf(rows);
  const names = await displayNames(rows.slice(0, TOP).map((r) => r.userId));
  await standingsRef(tournamentId).set({
    rows: rows.slice(0, TOP).map((r) => ({ ...r, name: names.get(r.userId)! })),
    totals,
    badges,
    ...next,
    players: rows.length,
    updatedAt: new Date(),
  });
  if (totalsChanged || !same(previous.badges, badges)) await refreshGeneral();
}

/**
 * Classement général et classements par saison : somme des points de chaque utilisateur.
 * `totals` et `badges` couvrent tout le monde : un groupe d'amis en tire son propre classement.
 */
export const refreshGeneral = () => oneAtATime('leaderboard', computeLeaderboards);

async function computeLeaderboards() {
  const tournaments = await db.collection('tournaments').get();
  // Les modèles et les tournois pas encore commencés n'ont pas de points : on ne les lit pas.
  const scored = tournaments.docs.filter(
    (t) => !t.data().isTemplate && t.data().status !== 'upcoming',
  );
  const all = await Promise.all(scored.map((t) => standingsRef(t.id).get()));

  type Badges = Record<string, Partial<Record<BadgeId, number>>>;
  const boards = new Map<string, { totals: Totals; badges: Badges }>([
    ['general', { totals: {}, badges: {} }],
  ]);
  const seasons = new Set<string>();
  scored.forEach((tournament, index) => {
    const data = all[index]!.data();
    if (!data) return;
    const ids = ['general'];
    const season = seasonOf(toDate(tournament.data().startAt));
    if (season) {
      seasons.add(season);
      ids.push(`season_${season}`);
    }
    for (const id of ids) {
      const board = boards.get(id) ?? { totals: {}, badges: {} };
      boards.set(id, board);
      for (const [userId, row] of Object.entries((data.totals ?? {}) as Totals)) {
        addTotals(board.totals, userId, row);
      }
      for (const [userId, earned] of Object.entries(
        (data.badges ?? {}) as Record<string, BadgeId[]>,
      )) {
        const counts = (board.badges[userId] ??= {});
        for (const badge of earned) counts[badge] = (counts[badge] ?? 0) + 1;
      }
    }
  });

  for (const [id, { totals, badges }] of boards) {
    // Même tri et mêmes égalités que le classement d'un tournoi.
    const rows = rankRows(Object.entries(totals).map(([userId, row]) => ({ userId, ...row })));
    const top = rows.slice(0, TOP);
    const names = await displayNames(top.map((r) => r.userId));
    await db
      .collection('leaderboard')
      .doc(id)
      .set({
        rows: top.map((r) => ({
          ...r,
          name: names.get(r.userId)!,
          // Titre affiché à côté du pseudo : le badge le plus prestigieux.
          title: BADGES.find((badge) => badges[r.userId]?.[badge]) ?? null,
        })),
        totals,
        badges,
        players: rows.length,
        ...(id === 'general' ? { seasons: [...seasons].sort().reverse() } : {}),
        updatedAt: new Date(),
      });
  }
}
