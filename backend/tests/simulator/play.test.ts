import { describe, expect, it } from 'vitest';
import {
  createPlayer,
  createRandom,
  fakeName,
  fakeTeamName,
  guessAnswer,
  guessBracket,
  guessWinner,
  playDuel,
  playFfa,
  winProbability,
  type SimPlayer,
  type SimStat,
} from '../../src/simulator/play.js';

const CHARACTERS = ['Braise', 'Givre', 'Ronce', 'Volt'];
const STATS: SimStat[] = [
  { key: 'character', type: 'choice', choices: CHARACTERS },
  { key: 'kills', type: 'number', choices: [] },
];
const player = (id: string, skill: number): SimPlayer => ({
  participantId: id,
  skill,
  mains: ['Braise', 'Givre'],
});

describe('hasard reproductible', () => {
  it('même graine, mêmes résultats', () => {
    const a = createRandom(42);
    const b = createRandom(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe('arbre complet simulé', () => {
  const duel = (id: string, round: number, slots: (string | { from: string })[]) => ({
    id,
    round,
    slots: slots.map((slot) =>
      typeof slot === 'string'
        ? { participantId: slot }
        : { participantId: null, source: { type: 'winner', matchId: slot.from } },
    ),
  });
  const matches = [
    duel('d1', 1, ['a', 'b']),
    duel('d2', 1, ['c', 'd']),
    duel('f', 2, [{ from: 'd1' }, { from: 'd2' }]),
  ];
  const players = new Map(['a', 'b', 'c', 'd'].map((id) => [id, player(id, 1500)]));

  it('choisit un vainqueur possible pour chaque match', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const picks = guessBracket(createRandom(seed), matches, players);
      expect(['a', 'b']).toContain(picks.d1);
      expect(['c', 'd']).toContain(picks.d2);
      expect([picks.d1, picks.d2]).toContain(picks.f);
    }
  });
});

describe('joueurs fictifs', () => {
  it('pseudos inventés, différents et stables', () => {
    const names = Array.from({ length: 100 }, (_, i) => fakeName(i));
    expect(new Set(names).size).toBe(100);
    expect(fakeName(0)).toBe('RenardRapide1');
    expect(names.join(' ')).not.toContain('@');
    expect(fakeTeamName(0)).toBe('Team RenardRapide1');
  });

  it('niveaux répartis autour de 1500, deux personnages favoris', () => {
    const random = createRandom(1);
    const players = Array.from({ length: 200 }, (_, i) =>
      createPlayer(random, `p${i}`, CHARACTERS),
    );
    const mean = players.reduce((sum, p) => sum + p.skill, 0) / players.length;
    expect(mean).toBeGreaterThan(1450);
    expect(mean).toBeLessThan(1550);
    expect(players.every((p) => p.mains.length === 2)).toBe(true);
  });
});

describe('duels', () => {
  it('le score respecte le BO et les manches ont leurs statistiques', () => {
    const result = playDuel(createRandom(3), player('a', 1500), player('b', 1500), 5, STATS);
    const [x, y] = result.scores!;
    expect(Math.max(x, y)).toBe(3);
    expect(Math.min(x, y)).toBeLessThan(3);
    expect(result.games).toHaveLength(x + y);
    for (const game of result.games) {
      expect(game.stats.filter((s) => s.key === 'character')).toHaveLength(2);
      expect(game.stats.filter((s) => s.key === 'kills')).toHaveLength(2);
      expect(CHARACTERS).toContain(game.stats[0]!.value);
    }
  });

  it('le favori gagne plus souvent, mais pas toujours', () => {
    const random = createRandom(7);
    const strong = player('fort', 1800);
    const weak = player('faible', 1400);
    expect(winProbability(strong, weak)).toBeGreaterThan(0.9);
    let strongWins = 0;
    for (let i = 0; i < 500; i++) {
      const [s] = playDuel(random, strong, weak, 1, []).scores!;
      if (s === 1) strongWins++;
    }
    expect(strongWins).toBeGreaterThan(400);
    expect(strongWins).toBeLessThan(500);
  });
});

describe('FFA', () => {
  it('classe tous les participants une fois, le meilleur finit souvent devant', () => {
    const random = createRandom(9);
    const players = [player('a', 1900), player('b', 1500), player('c', 1300), player('d', 1500)];
    let aFirst = 0;
    for (let i = 0; i < 200; i++) {
      const { ranking } = playFfa(random, players);
      expect([...ranking!].sort()).toEqual(['a', 'b', 'c', 'd']);
      if (ranking![0] === 'a') aFirst++;
    }
    expect(aFirst).toBeGreaterThan(100);
  });
});

describe('réponses des spectateurs', () => {
  it('donne une réponse du bon type', () => {
    const random = createRandom(5);
    const players = [player('a', 1700), player('b', 1500), player('c', 1400)];
    expect(['a', 'b', 'c']).toContain(
      guessAnswer(random, { answerType: 'participant', choices: [], size: null }, players),
    );
    expect(
      guessAnswer(random, { answerType: 'participants', choices: [], size: 2 }, players),
    ).toHaveLength(2);
    expect(CHARACTERS).toContain(
      guessAnswer(random, { answerType: 'choice', choices: CHARACTERS, size: null }, players),
    );
    expect(
      typeof guessAnswer(random, { answerType: 'boolean', choices: [], size: null }, players),
    ).toBe('boolean');
    expect(
      Number.isInteger(
        guessAnswer(random, { answerType: 'number', choices: [], size: null }, players),
      ),
    ).toBe(true);
  });
});

describe('mapLimit', () => {
  it('traite tout, dans l’ordre, sans dépasser la limite', async () => {
    const { mapLimit } = await import('../../src/simulator/mapLimit.js');
    let running = 0;
    let peak = 0;
    const result = await mapLimit([1, 2, 3, 4, 5], 2, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      return n * 10;
    });
    expect(result).toEqual([10, 20, 30, 40, 50]);
    expect(peak).toBe(2);
  });
});

describe('pronostics des spectateurs', () => {
  it('un participant du match, score exact cohérent avec le BO', () => {
    const random = createRandom(11);
    const players = [player('a', 1900), player('b', 1300)];
    let favourite = 0;
    for (let i = 0; i < 200; i++) {
      const { winnerId, score } = guessWinner(random, players, 5);
      expect(['a', 'b']).toContain(winnerId);
      if (score) expect(score.winner).toBe(3);
      if (score) expect(score.loser).toBeLessThan(3);
      if (winnerId === 'a') favourite++;
    }
    expect(favourite).toBeGreaterThan(150);
    expect(guessWinner(random, [...players, player('c', 1500)], 1).score).toBeNull();
  });
});
