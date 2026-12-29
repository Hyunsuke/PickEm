// Simulateur : joueurs fictifs et résultats de matchs réalistes (fonctions pures).
//
// Chaque joueur a un niveau caché (façon Elo) : le favori gagne plus souvent, mais pas
// toujours. Il a aussi ses personnages favoris, et ses kills dépendent de son niveau.
// Le hasard vient d'une graine : la même graine donne les mêmes résultats (tests, démo).

import { walkBracket, type BracketMatch } from '../predictions/bracket.js';

/** Générateur aléatoire reproductible (mulberry32) : renvoie un nombre dans [0, 1[. */
export type Random = () => number;

export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Entier entre min et max inclus. */
export const randomInt = (random: Random, min: number, max: number) =>
  min + Math.floor(random() * (max - min + 1));

export const pick = <T>(random: Random, list: T[]): T => list[Math.floor(random() * list.length)]!;

/** Loi normale (Box-Muller), pour répartir les niveaux autour d'une moyenne. */
function normal(random: Random, mean: number, deviation: number) {
  const u = 1 - random();
  const v = random();
  return mean + deviation * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ---------- Joueurs fictifs ----------

const ANIMALS = [
  'Renard',
  'Loup',
  'Lynx',
  'Faucon',
  'Ours',
  'Tigre',
  'Corbeau',
  'Requin',
  'Cobra',
  'Panda',
];
const ADJECTIVES = [
  'Rapide',
  'Calme',
  'Agile',
  'Sombre',
  'Vif',
  'Rusé',
  'Brave',
  'Discret',
  'Fier',
  'Zen',
];

/** Pseudo inventé et stable pour le n-ième compte (aucune donnée réelle). */
export function fakeName(index: number) {
  const animal = ANIMALS[index % ANIMALS.length]!;
  const adjective = ADJECTIVES[Math.floor(index / ANIMALS.length) % ADJECTIVES.length]!;
  return `${animal}${adjective}${index + 1}`;
}

/** Nom d'équipe inventé, sur le même principe. */
export const fakeTeamName = (index: number) => `Team ${fakeName(index)}`;

export interface SimPlayer {
  participantId: string;
  /** Niveau caché, autour de 1500. */
  skill: number;
  /** Personnages favoris, du plus joué au moins joué. */
  mains: string[];
}

export function createPlayer(
  random: Random,
  participantId: string,
  characters: string[],
): SimPlayer {
  const shuffled = [...characters].sort(() => random() - 0.5);
  return {
    participantId,
    skill: Math.round(normal(random, 1500, 200)),
    mains: shuffled.slice(0, 2),
  };
}

/** Probabilité que A gagne une manche contre B (formule Elo). */
export const winProbability = (a: SimPlayer, b: SimPlayer) =>
  1 / (1 + 10 ** ((b.skill - a.skill) / 400));

// ---------- Résultats ----------

export interface SimStat {
  key: string;
  type: 'choice' | 'number' | 'boolean';
  choices: string[];
}

/** Une statistique relevée pendant une manche. */
type GameStat = { participantId: string; key: string; value: string | number };

/** Ce que l'API attend pour un résultat (PUT …/matches/:matchId/result). */
export interface SimResult {
  scores?: [number, number];
  ranking?: string[];
  games: {
    number: number;
    winnerId: string | null;
    map: null;
    stats: GameStat[];
  }[];
}

/** Statistiques d'un joueur pour une manche : son personnage, ses kills, MVP s'il gagne. */
function gameStats(random: Random, player: SimPlayer, won: boolean, stats: SimStat[]): GameStat[] {
  return stats.flatMap((stat): GameStat[] => {
    if (stat.type === 'choice') {
      // 70 % de chances de jouer son personnage favori, sinon son second ou un autre.
      const roll = random();
      const value =
        roll < 0.7 ? player.mains[0] : roll < 0.9 ? player.mains[1] : pick(random, stat.choices);
      return value ? [{ participantId: player.participantId, key: stat.key, value }] : [];
    }
    if (stat.type === 'number') {
      const bonus = Math.round((player.skill - 1500) / 100);
      const value = Math.max(
        0,
        (won ? randomInt(random, 8, 18) : randomInt(random, 2, 12)) + bonus,
      );
      return [{ participantId: player.participantId, key: stat.key, value }];
    }
    return won ? [{ participantId: player.participantId, key: stat.key, value: 1 }] : [];
  });
}

/** Duel : manches jouées une à une jusqu'à ce qu'un joueur en gagne assez pour le BO. */
export function playDuel(
  random: Random,
  a: SimPlayer,
  b: SimPlayer,
  bestOf: number,
  stats: SimStat[],
): SimResult {
  const toWin = Math.ceil(bestOf / 2);
  const scores: [number, number] = [0, 0];
  const games: SimResult['games'] = [];
  while (scores[0] < toWin && scores[1] < toWin) {
    const aWins = random() < winProbability(a, b);
    scores[aWins ? 0 : 1]++;
    games.push({
      number: games.length + 1,
      winnerId: (aWins ? a : b).participantId,
      map: null,
      stats: [...gameStats(random, a, aWins, stats), ...gameStats(random, b, !aWins, stats)],
    });
  }
  return { scores, games };
}

/** FFA : classement selon le niveau, avec une part de hasard (un outsider peut gagner). */
export function playFfa(random: Random, players: SimPlayer[]): SimResult {
  const ranking = players
    .map((player) => ({ id: player.participantId, performance: normal(random, player.skill, 250) }))
    .sort((x, y) => y.performance - x.performance)
    .map((entry) => entry.id);
  return { ranking, games: [] };
}

// ---------- Réponses des spectateurs ----------

export interface SimQuestion {
  answerType: 'choice' | 'participant' | 'participants' | 'number' | 'boolean';
  choices: string[];
  size: number | null;
}

/** Pronostic d'un spectateur sur un duel ou une FFA : plutôt le favori, avec son intuition. */
export function guessWinner(random: Random, players: SimPlayer[], bestOf: number) {
  const winner = [...players].sort(
    (a, b) => normal(random, b.skill, 200) - normal(random, a.skill, 200),
  )[0]!;
  const toWin = Math.ceil(bestOf / 2);
  // Un spectateur sur deux tente le score exact (duels en BO3 ou plus).
  const score =
    players.length === 2 && toWin > 1 && random() < 0.5
      ? { winner: toWin, loser: randomInt(random, 0, toWin - 1) }
      : null;
  return { winnerId: winner.participantId, score };
}

/** Arbre complet d'un spectateur : un favori à chaque match, jusqu'à la finale. */
export function guessBracket(
  random: Random,
  matches: BracketMatch[],
  players: Map<string, SimPlayer>,
): Record<string, string> {
  const picks: Record<string, string> = {};
  // Chaque choix fait apparaître de nouvelles affiches au tour suivant.
  for (;;) {
    const open = walkBracket(matches, picks).filter((s) => s.toPick && s.winnerId === undefined);
    if (open.length === 0) return picks;
    for (const { match, slots } of open) {
      const duel = slots.map((id) => players.get(id!)!);
      picks[match.id] = guessWinner(random, duel, 1).winnerId;
    }
  }
}

/** Une réponse plausible de spectateur : il a tendance à miser sur les favoris. */
export function guessAnswer(random: Random, question: SimQuestion, players: SimPlayer[]) {
  // Classement « vu du public » : le niveau, brouillé par l'intuition de chacun.
  const byHunch = [...players]
    .map((p) => ({ id: p.participantId, hunch: normal(random, p.skill, 200) }))
    .sort((x, y) => y.hunch - x.hunch)
    .map((p) => p.id);
  switch (question.answerType) {
    case 'choice':
      return pick(random, question.choices);
    case 'participant':
      return byHunch[0]!;
    case 'participants':
      return byHunch.slice(0, question.size ?? 1);
    case 'number':
      return randomInt(random, 0, 12);
    case 'boolean':
      return random() < 0.5;
  }
}
