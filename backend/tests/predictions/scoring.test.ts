import { describe, it, expect } from 'vitest';
import { DEFAULT_RULES, roundMultiplier, validateRules } from '../../src/predictions/rules.js';
import { diffResults, scoreAll, scorePrediction } from '../../src/predictions/scoring.js';
import type {
  BracketPrediction,
  MatchResult,
  PhaseFormat,
  ScoringRules,
} from '../../src/predictions/types.js';
import { finished, match, pick } from './helpers.js';

// Barème par défaut : 10 pts le bon vainqueur, +5 le score exact, ×2 à chaque tour d'arbre.
const context = (
  matches: MatchResult[],
  format: PhaseFormat = 'single_elimination',
  rules: ScoringRules = DEFAULT_RULES,
) => ({
  matches: new Map(matches.map((m) => [m.id, m])),
  phaseFormats: { final: format },
  rules,
});

describe('barème', () => {
  it('double les points à chaque tour d’un arbre', () => {
    expect(roundMultiplier({ round: 1 }, 'single_elimination', DEFAULT_RULES)).toBe(1);
    expect(roundMultiplier({ round: 3 }, 'single_elimination', DEFAULT_RULES)).toBe(4);
  });

  it('compte le tableau des perdants comme un tour normal (round négatif)', () => {
    expect(roundMultiplier({ round: -2 }, 'double_elimination', DEFAULT_RULES)).toBe(2);
  });

  it('ne fait pas monter les points en poules ni en ronde suisse', () => {
    expect(roundMultiplier({ round: 5 }, 'swiss', DEFAULT_RULES)).toBe(1);
    expect(roundMultiplier({ round: 3 }, 'round_robin', DEFAULT_RULES)).toBe(1);
  });

  it('signale chaque champ invalide avec une correction', () => {
    const errors = validateRules({
      winnerPoints: -3,
      exactScoreBonus: 5,
      bracketPoints: 2.5,
      roundGrowth: 10,
    });
    expect(errors.map((e) => e.field)).toEqual(['winnerPoints', 'bracketPoints', 'roundGrowth']);
    expect(errors[0]!.message).toMatch(/par exemple/);
  });

  it('accepte le barème par défaut', () => {
    expect(validateRules(DEFAULT_RULES)).toEqual([]);
  });
});

describe('pronostic match par match', () => {
  it('ne rapporte rien tant que le match n’est pas terminé', () => {
    const result = scorePrediction(pick('alice', 'kestrel'), context([match()]));
    expect(result.picks[0]).toMatchObject({ outcome: 'pending', points: 0 });
  });

  it('rapporte les points du bon vainqueur', () => {
    const result = scorePrediction(pick('alice', 'kestrel'), context([finished(3, 1)]));
    expect(result.points).toBe(10);
    expect(result.picks[0]).toMatchObject({ outcome: 'correct', exact: false });
  });

  it('ajoute le bonus quand le score exact est juste', () => {
    const result = scorePrediction(
      pick('alice', 'kestrel', { winner: 3, loser: 1 }),
      context([finished(3, 1)]),
    );
    expect(result.points).toBe(15);
    expect(result.picks[0]!.exact).toBe(true);
  });

  it('ne donne que le vainqueur si le score est faux', () => {
    const result = scorePrediction(
      pick('alice', 'kestrel', { winner: 3, loser: 2 }),
      context([finished(3, 1)]),
    );
    expect(result.points).toBe(10);
  });

  it('lit le score exact du point de vue du vainqueur, quel que soit l’ordre des emplacements', () => {
    const result = scorePrediction(
      pick('alice', 'brume', { winner: 3, loser: 0 }),
      context([finished(0, 3)]),
    );
    expect(result.points).toBe(15);
  });

  it('ne rapporte rien sur un mauvais vainqueur', () => {
    const result = scorePrediction(
      pick('alice', 'brume', { winner: 3, loser: 1 }),
      context([finished(3, 1)]),
    );
    expect(result.picks[0]).toMatchObject({ outcome: 'wrong', points: 0 });
  });

  it('multiplie les points en demi-finale (3e tour)', () => {
    const result = scorePrediction(
      pick('alice', 'kestrel', { winner: 3, loser: 1 }),
      context([finished(3, 1, { round: 3 })]),
    );
    expect(result.points).toBe(60); // (10 + 5) × 4
  });

  it('annule le pronostic en cas de forfait', () => {
    const result = scorePrediction(
      pick('alice', 'kestrel'),
      context([finished(3, 0, { forfeit: true })]),
    );
    expect(result.picks[0]).toMatchObject({ outcome: 'void', points: 0 });
  });

  it('annule le pronostic si le match a disparu', () => {
    const result = scorePrediction(pick('alice', 'kestrel'), context([]));
    expect(result.picks[0]!.outcome).toBe('void');
  });

  it('compte faux un vainqueur sur un match nul', () => {
    const result = scorePrediction(
      pick('alice', 'kestrel'),
      context([finished(1, 1)], 'round_robin'),
    );
    expect(result.picks[0]!.outcome).toBe('wrong');
  });

  it('ne donne pas de bonus de score exact en FFA', () => {
    const ffa = match({
      status: 'finished',
      slots: [
        { participantId: 'kestrel', score: 3 },
        { participantId: 'brume', score: 1 },
        { participantId: 'volt', score: 0 },
      ],
      winnerId: 'kestrel',
    });
    const result = scorePrediction(
      pick('alice', 'kestrel', { winner: 3, loser: 1 }),
      context([ffa], 'ffa'),
    );
    expect(result.points).toBe(10);
  });
});

describe('pronostic de l’arbre complet', () => {
  const bracket: BracketPrediction = {
    id: 'alice-arbre',
    userId: 'alice',
    kind: 'bracket',
    phaseId: 'final',
    picks: { sf1: 'kestrel', sf2: 'volt', f: 'kestrel' },
  };
  const results = [
    finished(3, 1, { id: 'sf1', round: 1 }),
    match({
      id: 'sf2',
      round: 1,
      status: 'finished',
      slots: [
        { participantId: 'volt', score: 0 },
        { participantId: 'atoll', score: 3 },
      ],
      winnerId: 'atoll',
    }),
    match({ id: 'f', round: 2 }),
  ];

  it('note chaque match de l’arbre et additionne les points', () => {
    const result = scorePrediction(bracket, context(results));
    expect(result.picks.map((p) => p.outcome)).toEqual(['correct', 'wrong', 'pending']);
    expect(result.points).toBe(10);
  });

  it('rapporte plus pour la finale que pour un premier tour', () => {
    const done = [...results.slice(0, 2), finished(3, 2, { id: 'f', round: 2 })];
    const result = scorePrediction(bracket, context(done));
    expect(result.points).toBe(10 + 0 + 20);
  });
});

describe('recalcul en cascade', () => {
  it('reprend les points quand un score est corrigé après un litige', () => {
    const predictions = [pick('alice', 'kestrel', { winner: 3, loser: 1 }), pick('bob', 'brume')];

    const before = scoreAll(predictions, context([finished(3, 1)]));
    // L'administrateur tranche le litige : c'était en fait 1-3 pour Brume.
    const after = scoreAll(predictions, context([finished(1, 3)]));

    expect(after.map((r) => r.points)).toEqual([0, 10]);
    expect(diffResults(before, after)).toEqual([
      { predictionId: 'alice-m1', userId: 'alice', before: 15, after: 0 },
      { predictionId: 'bob-m1', userId: 'bob', before: 0, after: 10 },
    ]);
  });

  it('ne produit aucune ligne d’historique si rien ne change', () => {
    const predictions = [pick('alice', 'kestrel')];
    const once = scoreAll(predictions, context([finished(3, 1)]));
    const twice = scoreAll(predictions, context([finished(3, 1)]));
    expect(diffResults(once, twice)).toEqual([]);
  });

  it('remet à zéro les points d’un pronostic supprimé', () => {
    const before = scoreAll([pick('alice', 'kestrel')], context([finished(3, 1)]));
    expect(diffResults(before, [])).toEqual([
      { predictionId: 'alice-m1', userId: 'alice', before: 10, after: 0 },
    ]);
  });
});
