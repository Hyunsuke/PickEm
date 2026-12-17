// Moteur des Pick'em (fonctions pures, sans Firestore).
//
// 1. availableQuestions : les questions qu'on peut poser sur un tournoi, c'est-à-dire
//    seulement celles qu'on saura résoudre avec ses données (pas de question sur les
//    personnages si l'import ne les fournit pas).
// 2. resolveQuestion : la bonne réponse une fois le tournoi terminé, ou l'annulation de la
//    question si une donnée attendue manque.
// 3. scoreAnswer : les points d'une réponse.
//
// Un tournoi interne et un tournoi importé (start.gg) ont la même forme : le moteur ne sait
// pas d'où viennent les données.

import type { PhaseFormat, TournamentStatus } from '../connectors/types.js';

// ---------- Données lues ----------

export interface PickemStat {
  key: string;
  label: string;
  type: 'choice' | 'number' | 'boolean';
  choices: string[];
  /** Trouvée dans les données (import) et non déclarée pour le jeu : liste peut-être incomplète. */
  observed?: boolean;
}

export interface PickemMatch {
  id: string;
  phaseId: string;
  round: number;
  roundName: string;
  status: TournamentStatus;
  winnerId: string | null;
  forfeit: boolean;
  bye?: boolean;
  skipped?: boolean;
  resetOf?: string | null;
  slots: { participantId: string | null; score: number | null }[];
  games: {
    map: string | null;
    stats: { participantId: string; key: string; value: string | number }[];
  }[];
}

export interface PickemData {
  status: TournamentStatus;
  phases: { id: string; order: number; format: PhaseFormat }[];
  /** `active` : peut encore jouer (pas désinscrit, refusé ou absent). */
  participants: {
    id: string;
    name: string;
    seed: number | null;
    placement: number | null;
    active: boolean;
  }[];
  matches: PickemMatch[];
  /** Statistiques déclarées pour le jeu (tournoi interne) ; vide pour un import. */
  stats: PickemStat[];
}

// ---------- Questions ----------

export type Template =
  | 'most_picked'
  | 'top_stat'
  | 'count'
  | 'winner'
  | 'top_n'
  | 'biggest_upset'
  | 'final_sweep'
  | 'low_seed_top4';

export type Metric = 'forfeits' | 'deciding_matches' | 'final_stat_total';

export interface QuestionParams {
  statKey?: string;
  metric?: Metric;
  n?: number;
  seedAbove?: number;
}

export type AnswerType = 'choice' | 'participant' | 'participants' | 'number' | 'boolean';

export type Answer = string | string[] | number | boolean;

/** Une question prête à être posée. */
export interface QuestionDef {
  /** Identifiant stable, ex. « most_picked-character » : une question n'est posée qu'une fois. */
  id: string;
  template: Template;
  params: QuestionParams;
  category: string;
  title: string;
  answerType: AnswerType;
  /** Valeurs possibles d'une question « choice ». */
  choices: string[];
  /** Nombre de participants à choisir (top N). */
  size: number | null;
  /**
   * Réponse libre : les choix ne sont que des suggestions. C'est le cas d'une statistique
   * d'import en cours (valeurs déjà vues) : la bonne réponse peut ne pas encore y figurer.
   */
  open?: boolean;
}

const CATEGORIES = {
  most_picked: 'Le plus choisi',
  top_stat: 'Le meilleur sur une statistique',
  count: 'Un total ou un nombre',
  winner: 'Classement',
  top_n: 'Classement',
  biggest_upset: 'Classement',
  final_sweep: 'Oui / non',
  low_seed_top4: 'Oui / non',
} satisfies Record<Template, string>;

/** Libellés des statistiques connues des imports (les jeux internes ont les leurs). */
const KNOWN_LABELS: Record<string, string> = { character: 'Personnage', map: 'Carte' };

// ---------- Lecture des données ----------

const played = (m: PickemMatch) => m.status === 'finished' && !m.bye && !m.skipped;

const isDuel = (m: PickemMatch) =>
  m.slots.length === 2 && m.slots.every((s) => s.participantId !== null);

/** Toutes les valeurs relevées pour une clé (« map » = carte de la manche). */
function valuesOf(matches: PickemMatch[], key: string) {
  const values: { participantId: string | null; value: string | number }[] = [];
  for (const match of matches.filter(played)) {
    for (const game of match.games ?? []) {
      if (key === 'map') {
        if (game.map) values.push({ participantId: null, value: game.map });
        continue;
      }
      for (const stat of game.stats ?? []) {
        if (stat.key === key) values.push({ participantId: stat.participantId, value: stat.value });
      }
    }
  }
  return values;
}

/**
 * Statistiques utilisables : celles déclarées pour le jeu, plus celles trouvées dans les
 * données (imports : personnages, cartes…), avec les valeurs déjà observées comme choix.
 */
export function statsOf(data: PickemData): PickemStat[] {
  const stats = new Map(data.stats.map((stat) => [stat.key, { ...stat }]));
  const observed = new Map<string, Set<string | number>>();
  for (const match of data.matches.filter(played)) {
    for (const game of match.games ?? []) {
      if (game.map) observed.set('map', (observed.get('map') ?? new Set()).add(game.map));
      for (const stat of game.stats ?? []) {
        observed.set(stat.key, (observed.get(stat.key) ?? new Set()).add(stat.value));
      }
    }
  }
  for (const [key, values] of observed) {
    if (stats.has(key)) continue;
    const numeric = [...values].every((v) => typeof v === 'number');
    stats.set(key, {
      key,
      label: KNOWN_LABELS[key] ?? key,
      type: numeric ? 'number' : 'choice',
      choices: numeric ? [] : [...values].map(String).sort((a, b) => a.localeCompare(b, 'fr')),
      observed: true,
    });
  }
  return [...stats.values()];
}

/** Dernière étape du tournoi. */
const lastPhase = (data: PickemData) => [...data.phases].sort((a, b) => b.order - a.order)[0];

const isElimination = (format: PhaseFormat | undefined) =>
  format === 'single_elimination' || format === 'double_elimination';

/**
 * La finale : le dernier match joué du tableau principal de la dernière étape (une
 * élimination). En double élimination, la revanche de la grande finale si elle a été jouée.
 */
export function finalMatch(data: PickemData): PickemMatch | null {
  const phase = lastPhase(data);
  if (!phase || !isElimination(phase.format)) return null;
  const main = data.matches.filter((m) => m.phaseId === phase.id && m.round > 0 && played(m));
  if (main.length === 0) return null;
  const top = Math.max(...main.map((m) => m.round));
  const candidates = main.filter((m) => m.round === top);
  return candidates.find((m) => m.resetOf || /reset/i.test(m.roundName)) ?? candidates[0]!;
}

// ---------- Questions disponibles ----------

function question(
  template: Template,
  params: QuestionParams,
  title: string,
  answerType: AnswerType,
  extra: { choices?: string[]; size?: number; open?: boolean } = {},
): QuestionDef {
  return {
    // Ex. « most_picked-character », « count-final_stat_total-kills », « winner ».
    id: [template, ...Object.values(params)].join('-'),
    template,
    params,
    category: CATEGORIES[template],
    title,
    answerType,
    choices: extra.choices ?? [],
    size: extra.size ?? null,
    open: extra.open ?? false,
  };
}

/**
 * Les questions qu'on saura résoudre avec les données de ce tournoi.
 * Une question qui dépend d'une donnée (personnages, statistiques, seeds, finale à
 * élimination) n'est proposée que si cette donnée existe ou est prévue par le jeu.
 */
export function availableQuestions(data: PickemData): QuestionDef[] {
  const questions: QuestionDef[] = [];
  const stats = statsOf(data);
  const active = data.participants.filter((p) => p.active);
  const hasDuels = data.phases.some((p) => p.format !== 'ffa');
  const finalIsElimination = isElimination(lastPhase(data)?.format);
  const hasSeeds = data.participants.some((p) => p.seed !== null);

  for (const stat of stats.filter((s) => s.type === 'choice' && s.choices.length > 0)) {
    questions.push(
      question(
        'most_picked',
        { statKey: stat.key },
        `${stat.label} : le plus joué du tournoi ?`,
        'choice',
        { choices: stat.choices, open: !!stat.observed },
      ),
    );
  }

  if (active.length >= 2) {
    for (const stat of stats.filter((s) => s.type !== 'choice')) {
      questions.push(
        question(
          'top_stat',
          { statKey: stat.key },
          `Qui cumulera le plus de « ${stat.label} » sur le tournoi ?`,
          'participant',
        ),
      );
    }
  }

  questions.push(
    question('count', { metric: 'forfeits' }, 'Combien de forfaits y aura-t-il ?', 'number'),
  );
  if (hasDuels) {
    questions.push(
      question(
        'count',
        { metric: 'deciding_matches' },
        'Combien de matchs iront jusqu’à la manche décisive ?',
        'number',
      ),
    );
  }
  if (finalIsElimination) {
    for (const stat of stats.filter((s) => s.type === 'number')) {
      questions.push(
        question(
          'count',
          { metric: 'final_stat_total', statKey: stat.key },
          `Total de « ${stat.label} » en finale ?`,
          'number',
        ),
      );
    }
  }

  if (active.length >= 2) {
    questions.push(question('winner', {}, 'Qui remportera le tournoi ?', 'participant'));
  }
  for (const n of [4, 8]) {
    if (active.length > n) {
      questions.push(
        question('top_n', { n }, `Qui composera le top ${n} ?`, 'participants', { size: n }),
      );
    }
  }
  if (hasSeeds && active.length >= 4) {
    questions.push(
      question(
        'biggest_upset',
        {},
        'Qui fera la plus grosse surprise (meilleur classement final par rapport à son seed) ?',
        'participant',
      ),
    );
  }
  if (finalIsElimination) {
    questions.push(
      question(
        'final_sweep',
        {},
        'Le vainqueur de la finale gagnera-t-il sans perdre une seule manche ?',
        'boolean',
      ),
    );
  }
  if (hasSeeds && active.length > 8) {
    questions.push(
      question(
        'low_seed_top4',
        { seedAbove: 8 },
        'Un participant classé au-delà de la 8e tête de série atteindra-t-il le top 4 ?',
        'boolean',
      ),
    );
  }
  return questions;
}

// ---------- Validation d'une réponse ----------

/** Réponse normalisée, ou un message d'erreur clair (avec la correction attendue). */
export function checkAnswer(
  q: Pick<QuestionDef, 'answerType' | 'choices' | 'size' | 'open'>,
  answer: unknown,
  data: Pick<PickemData, 'participants'>,
): { answer: Answer } | { error: string } {
  const active = new Set(data.participants.filter((p) => p.active).map((p) => p.id));
  switch (q.answerType) {
    case 'choice': {
      if (q.open) {
        const text = typeof answer === 'string' ? answer.trim() : '';
        return text.length > 0 && text.length <= 60
          ? { answer: text }
          : { error: 'Indiquez une valeur (ex. un nom de personnage), 60 caractères au plus' };
      }
      return typeof answer === 'string' && q.choices.includes(answer)
        ? { answer }
        : { error: 'Choisissez une valeur de la liste' };
    }
    case 'participant':
      return typeof answer === 'string' && active.has(answer)
        ? { answer }
        : { error: 'Choisissez un participant du tournoi' };
    case 'participants': {
      const list = Array.isArray(answer) ? answer : [];
      const unique = new Set(list);
      if (list.length !== q.size || unique.size !== list.length) {
        return { error: `Choisissez exactement ${q.size} participants différents` };
      }
      if (list.some((id) => typeof id !== 'string' || !active.has(id))) {
        return { error: 'Choisissez uniquement des participants du tournoi' };
      }
      return { answer: list as string[] };
    }
    case 'number':
      return Number.isInteger(answer) && (answer as number) >= 0 && (answer as number) <= 100000
        ? { answer: answer as number }
        : { error: 'Indiquez un nombre entier positif (ex. 3)' };
    case 'boolean':
      return typeof answer === 'boolean' ? { answer } : { error: 'Répondez par oui ou non' };
  }
}

// ---------- Résolution ----------

/**
 * - pending : tournoi pas encore terminé
 * - resolved : `correct` contient la ou les bonnes réponses (plusieurs en cas d'égalité ;
 *   pour un top N, la composition exacte)
 * - cancelled : donnée attendue absente, `reason` l'explique
 */
export type Resolution =
  | { status: 'pending' }
  | { status: 'resolved'; correct: Answer }
  | { status: 'cancelled'; reason: string };

const cancelled = (reason: string): Resolution => ({ status: 'cancelled', reason });

/** Les clés qui reviennent le plus souvent (toutes en cas d'égalité). */
function mostFrequent(counts: Map<string, number>) {
  const max = Math.max(...counts.values());
  return [...counts].filter(([, count]) => count === max).map(([key]) => key);
}

export function resolveQuestion(
  q: Pick<QuestionDef, 'template' | 'params'>,
  data: PickemData,
): Resolution {
  if (data.status !== 'finished') return { status: 'pending' };
  const ranked = data.participants.filter((p) => p.placement !== null);
  const final = finalMatch(data);

  switch (q.template) {
    case 'most_picked': {
      const counts = new Map<string, number>();
      for (const { value } of valuesOf(data.matches, q.params.statKey!)) {
        counts.set(String(value), (counts.get(String(value)) ?? 0) + 1);
      }
      if (counts.size === 0) return cancelled('Aucune donnée relevée pour cette statistique');
      return { status: 'resolved', correct: mostFrequent(counts) };
    }

    case 'top_stat': {
      const totals = new Map<string, number>();
      for (const { participantId, value } of valuesOf(data.matches, q.params.statKey!)) {
        if (!participantId) continue;
        const amount = typeof value === 'number' ? value : value === 'true' ? 1 : 0;
        totals.set(participantId, (totals.get(participantId) ?? 0) + amount);
      }
      if (totals.size === 0) return cancelled('Aucune donnée relevée pour cette statistique');
      return { status: 'resolved', correct: mostFrequent(totals) };
    }

    case 'count': {
      if (q.params.metric === 'forfeits') {
        return { status: 'resolved', correct: data.matches.filter((m) => m.forfeit).length };
      }
      if (q.params.metric === 'deciding_matches') {
        const duels = data.matches.filter(
          (m) => played(m) && !m.forfeit && isDuel(m) && m.slots.every((s) => s.score !== null),
        );
        if (duels.length === 0) return cancelled('Aucun score de match disponible');
        const deciding = duels.filter((m) => {
          const [a, b] = m.slots.map((s) => s.score!) as [number, number];
          const high = Math.max(a, b);
          return high >= 2 && Math.min(a, b) === high - 1;
        });
        return { status: 'resolved', correct: deciding.length };
      }
      // Total d'une statistique en finale.
      if (!final) return cancelled('Pas de finale jouée');
      const values = valuesOf([final], q.params.statKey!);
      if (values.length === 0) return cancelled('Statistique non relevée pendant la finale');
      const total = values.reduce((sum, { value }) => sum + (Number(value) || 0), 0);
      return { status: 'resolved', correct: total };
    }

    case 'winner': {
      const winners = ranked.filter((p) => p.placement === 1).map((p) => p.id);
      if (winners.length === 0) return cancelled('Classement final indisponible');
      return { status: 'resolved', correct: winners };
    }

    case 'top_n': {
      const top = ranked.filter((p) => p.placement! <= q.params.n!).map((p) => p.id);
      if (top.length === 0) return cancelled('Classement final indisponible');
      return { status: 'resolved', correct: top };
    }

    case 'biggest_upset': {
      const both = ranked.filter((p) => p.seed !== null);
      if (both.length === 0) return cancelled('Seeds ou classement final indisponibles');
      const gains = new Map(both.map((p) => [p.id, p.seed! - p.placement!]));
      return { status: 'resolved', correct: mostFrequent(gains) };
    }

    case 'final_sweep': {
      if (!final || final.forfeit || final.slots.some((s) => s.score === null)) {
        return cancelled('Score de la finale indisponible');
      }
      return { status: 'resolved', correct: Math.min(...final.slots.map((s) => s.score!)) === 0 };
    }

    case 'low_seed_top4': {
      const both = ranked.filter((p) => p.seed !== null);
      if (both.length === 0) return cancelled('Seeds ou classement final indisponibles');
      return {
        status: 'resolved',
        correct: both.some((p) => p.seed! > q.params.seedAbove! && p.placement! <= 4),
      };
    }
  }
}

// ---------- Points ----------

export type Outcome = 'pending' | 'correct' | 'wrong' | 'void';

/**
 * Points d'une réponse. Même vocabulaire que le moteur de pronostics :
 * correct / wrong, void si la question est annulée, pending tant qu'elle n'est pas résolue.
 * Top N : points au prorata des participants bien placés.
 */
/** Deux textes égaux sans tenir compte des majuscules, accents et espaces (réponses libres). */
const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
const sameValue = (a: unknown, b: unknown) =>
  typeof a === 'string' && typeof b === 'string' ? normalize(a) === normalize(b) : a === b;

export function scoreAnswer(
  q: Pick<QuestionDef, 'answerType' | 'size'>,
  resolution: Resolution,
  answer: Answer,
  points: number,
): { outcome: Outcome; points: number } {
  if (resolution.status === 'pending') return { outcome: 'pending', points: 0 };
  if (resolution.status === 'cancelled') return { outcome: 'void', points: 0 };
  const { correct } = resolution;

  if (q.answerType === 'participants') {
    const top = new Set(correct as string[]);
    const hits = (answer as string[]).filter((id) => top.has(id)).length;
    const earned = Math.round((points * hits) / q.size!);
    return { outcome: hits === q.size ? 'correct' : 'wrong', points: earned };
  }
  const right = Array.isArray(correct)
    ? correct.some((value) => sameValue(value, answer))
    : sameValue(correct, answer);
  return right ? { outcome: 'correct', points } : { outcome: 'wrong', points: 0 };
}
