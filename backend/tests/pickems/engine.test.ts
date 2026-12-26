import { describe, expect, it } from 'vitest';
import {
  availableQuestions,
  checkAnswer,
  finalMatch,
  resolveQuestion,
  scoreAnswer,
  type PickemData,
  type PickemMatch,
} from '../../src/pickems/engine.js';

// Petit tournoi : élimination simple à 4 (demi-finales puis finale), BO3.
const match = (
  id: string,
  round: number,
  [a, b]: [string, string],
  [sa, sb]: [number | null, number | null],
  games: PickemMatch['games'] = [],
  extra: Partial<PickemMatch> = {},
): PickemMatch => ({
  id,
  phaseId: 'arbre',
  round,
  roundName: round === 2 ? 'Finale' : 'Demi-finale',
  status: 'finished',
  winnerId: sa !== null && sb !== null ? (sa > sb ? a : b) : null,
  forfeit: false,
  slots: [
    { participantId: a, score: sa },
    { participantId: b, score: sb },
  ],
  games,
  ...extra,
});

const pick = (p1: string, c1: string, p2: string, c2: string, map: string | null = null) => ({
  map,
  stats: [
    { participantId: p1, key: 'character', value: c1 },
    { participantId: p2, key: 'character', value: c2 },
  ],
});

function tournament(overrides: Partial<PickemData> = {}): PickemData {
  return {
    status: 'finished',
    phases: [{ id: 'arbre', order: 1, format: 'single_elimination' }],
    participants: [
      { id: 'a', name: 'Alpha', seed: 1, placement: 2, active: true },
      { id: 'b', name: 'Beta', seed: 4, placement: 1, active: true },
      { id: 'c', name: 'Gamma', seed: 2, placement: 3, active: true },
      { id: 'd', name: 'Delta', seed: 3, placement: 3, active: true },
    ],
    matches: [
      match('m1', 1, ['a', 'd'], [2, 0], [pick('a', 'Ninja', 'd', 'Robot', 'Arène')]),
      match('m2', 1, ['c', 'b'], [1, 2], [pick('c', 'Ninja', 'b', 'Ninja', 'Volcan')]),
      match('m3', 2, ['a', 'b'], [0, 2], [pick('a', 'Robot', 'b', 'Ninja', 'Arène')]),
    ],
    stats: [],
    ...overrides,
  };
}

const find = (data: PickemData, id: string) => {
  const q = availableQuestions(data).find((question) => question.id === id);
  if (!q) throw new Error(`question ${id} non proposée`);
  return q;
};

describe('questions proposées', () => {
  it('propose les personnages et les cartes seulement s’ils sont dans les données', () => {
    const ids = availableQuestions(tournament()).map((q) => q.id);
    expect(ids).toContain('most_picked-character');
    expect(ids).toContain('most_picked-map');

    const withoutCharacters = tournament({
      matches: tournament().matches.map((m) => ({ ...m, games: [] })),
    });
    const ids2 = availableQuestions(withoutCharacters).map((q) => q.id);
    expect(ids2).not.toContain('most_picked-character');
    expect(ids2).not.toContain('most_picked-map');
  });

  it('tournoi interne : propose les statistiques déclarées pour le jeu, même avant le début', () => {
    const data = tournament({
      status: 'upcoming',
      matches: [],
      stats: [
        { key: 'character', label: 'Personnage', type: 'choice', choices: ['Ryu', 'Ken'] },
        { key: 'kills', label: 'Kills', type: 'number', choices: [] },
      ],
    });
    const ids = availableQuestions(data).map((q) => q.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'most_picked-character',
        'top_stat-kills',
        'count-final_stat_total-kills',
      ]),
    );
    expect(find(data, 'most_picked-character').choices).toEqual(['Ryu', 'Ken']);
  });

  it('pas de question sur la finale si la dernière étape n’est pas une élimination', () => {
    const data = tournament({ phases: [{ id: 'arbre', order: 1, format: 'round_robin' }] });
    const ids = availableQuestions(data).map((q) => q.id);
    expect(ids).not.toContain('final_sweep');
  });

  it('pas de question sur les seeds sans seeds, ni de top 8 à 4 participants', () => {
    const data = tournament({
      participants: tournament().participants.map((p) => ({ ...p, seed: null })),
    });
    const ids = availableQuestions(data).map((q) => q.id);
    expect(ids).not.toContain('biggest_upset');
    expect(ids).not.toContain('top_n-8');
  });
});

describe('résolution', () => {
  it('attend la fin du tournoi', () => {
    const data = tournament({ status: 'ongoing' });
    expect(resolveQuestion(find(data, 'winner'), data)).toEqual({ status: 'pending' });
  });

  it('le plus choisi : personnage et carte, égalités comprises', () => {
    const data = tournament();
    expect(resolveQuestion(find(data, 'most_picked-character'), data)).toEqual({
      status: 'resolved',
      correct: ['Ninja'],
    });
    expect(resolveQuestion(find(data, 'most_picked-map'), data)).toEqual({
      status: 'resolved',
      correct: ['Arène'],
    });
  });

  it('le meilleur sur une statistique : somme par participant', () => {
    const kills = (p: string, value: number) => ({ participantId: p, key: 'kills', value });
    const data = tournament({
      matches: [
        match('m1', 1, ['a', 'd'], [2, 0], [{ map: null, stats: [kills('a', 5), kills('d', 9)] }]),
        match('m3', 2, ['a', 'b'], [0, 2], [{ map: null, stats: [kills('a', 6), kills('b', 3)] }]),
      ],
    });
    expect(resolveQuestion(find(data, 'top_stat-kills'), data)).toEqual({
      status: 'resolved',
      correct: ['a'],
    });
    expect(resolveQuestion(find(data, 'count-final_stat_total-kills'), data)).toEqual({
      status: 'resolved',
      correct: 9,
    });
  });

  it('nombres : forfaits et matchs allés en manche décisive', () => {
    const data = tournament();
    data.matches[0]!.forfeit = true;
    expect(resolveQuestion(find(data, 'count-forfeits'), data)).toEqual({
      status: 'resolved',
      correct: 1,
    });
    // Seul m2 (1-2) est allé à la manche décisive ; m1 est un forfait, m3 un 0-2.
    expect(resolveQuestion(find(data, 'count-deciding_matches'), data)).toEqual({
      status: 'resolved',
      correct: 1,
    });
  });

  it('classement : vainqueur, top N, plus grosse surprise', () => {
    const data = tournament({
      participants: [
        ...tournament().participants,
        { id: 'e', name: 'Epsilon', seed: 5, placement: 5, active: true },
      ],
    });
    expect(resolveQuestion(find(data, 'winner'), data)).toEqual({
      status: 'resolved',
      correct: ['b'],
    });
    expect(resolveQuestion(find(data, 'top_n-4'), data)).toEqual({
      status: 'resolved',
      correct: ['a', 'b', 'c', 'd'],
    });
    // Beta : seed 4, 1er → +3, la plus grosse surprise.
    expect(resolveQuestion(find(data, 'biggest_upset'), data)).toEqual({
      status: 'resolved',
      correct: ['b'],
    });
  });

  it('oui / non : finale sans manche perdue, petit seed dans le top 4', () => {
    const data = tournament();
    expect(finalMatch(data)?.id).toBe('m3');
    expect(resolveQuestion({ template: 'final_sweep', params: {} }, data)).toEqual({
      status: 'resolved',
      correct: true,
    });
    expect(resolveQuestion({ template: 'low_seed_top4', params: { seedAbove: 3 } }, data)).toEqual({
      status: 'resolved',
      correct: true,
    });
  });

  it('double élimination : la finale est la revanche si elle a été jouée', () => {
    const data = tournament({ phases: [{ id: 'arbre', order: 1, format: 'double_elimination' }] });
    data.matches.push(
      match('reset', 2, ['a', 'b'], [2, 1], [], { roundName: 'Grand Final Reset' }),
    );
    expect(finalMatch(data)?.id).toBe('reset');
  });

  describe('donnée attendue absente : question annulée', () => {
    it('statistique jamais relevée', () => {
      const data = tournament({
        matches: tournament().matches.map((m) => ({ ...m, games: [] })),
      });
      expect(
        resolveQuestion({ template: 'most_picked', params: { statKey: 'character' } }, data),
      ).toMatchObject({ status: 'cancelled' });
      expect(
        resolveQuestion({ template: 'top_stat', params: { statKey: 'kills' } }, data),
      ).toMatchObject({ status: 'cancelled' });
    });

    it('classement final ou seeds manquants', () => {
      const data = tournament({
        participants: tournament().participants.map((p) => ({ ...p, placement: null })),
      });
      for (const template of ['winner', 'biggest_upset', 'low_seed_top4'] as const) {
        expect(resolveQuestion({ template, params: { seedAbove: 8 } }, data)).toMatchObject({
          status: 'cancelled',
        });
      }
    });

    it('score de la finale manquant', () => {
      const data = tournament();
      data.matches[2]!.slots.forEach((slot) => (slot.score = null));
      expect(resolveQuestion({ template: 'final_sweep', params: {} }, data)).toMatchObject({
        status: 'cancelled',
        reason: 'Score de la finale indisponible',
      });
    });
  });
});

describe('réponses et points', () => {
  const data = tournament();

  it('vérifie la réponse selon le type de question', () => {
    expect(checkAnswer(find(data, 'winner'), 'b', data)).toEqual({ answer: 'b' });
    expect(checkAnswer(find(data, 'winner'), 'inconnu', data)).toHaveProperty('error');
    // Personnages trouvés dans les données d'un import : réponse libre (la liste n'est qu'une
    // suggestion) ; pour une statistique déclarée par le jeu, la liste est fermée.
    expect(checkAnswer(find(data, 'most_picked-character'), ' Pirate ', data)).toEqual({
      answer: 'Pirate',
    });
    expect(checkAnswer(find(data, 'most_picked-character'), '', data)).toHaveProperty('error');
    const declared = tournament({
      stats: [
        { key: 'character', label: 'Personnage', type: 'choice', choices: ['Ninja', 'Robot'] },
      ],
    });
    expect(checkAnswer(find(declared, 'most_picked-character'), 'Pirate', declared)).toHaveProperty(
      'error',
    );
    expect(checkAnswer(find(data, 'count-forfeits'), -1, data)).toHaveProperty('error');
    expect(checkAnswer(find(data, 'final_sweep'), 'oui', data)).toHaveProperty('error');
  });

  it('participant désinscrit : réponse refusée', () => {
    const withdrawn = tournament({
      participants: tournament().participants.map((p) => ({ ...p, active: p.id !== 'b' })),
    });
    expect(checkAnswer(find(data, 'winner'), 'b', withdrawn)).toHaveProperty('error');
  });

  it('bonne réponse, mauvaise réponse, égalité, question annulée', () => {
    const q = find(data, 'winner');
    const resolved = resolveQuestion(q, data);
    expect(scoreAnswer(q, resolved, 'b', 10)).toEqual({ outcome: 'correct', points: 10 });
    expect(scoreAnswer(q, resolved, 'a', 10)).toEqual({ outcome: 'wrong', points: 0 });
    expect(scoreAnswer(q, { status: 'cancelled', reason: 'x' }, 'b', 10)).toEqual({
      outcome: 'void',
      points: 0,
    });
    expect(scoreAnswer(q, { status: 'pending' }, 'b', 10)).toEqual({
      outcome: 'pending',
      points: 0,
    });
  });

  it('réponse libre : majuscules, accents et espaces ne comptent pas', () => {
    const q = find(data, 'most_picked-character');
    expect(q.open).toBe(true);
    const resolved = { status: 'resolved' as const, correct: ['Écho'] };
    expect(scoreAnswer(q, resolved, ' echo', 10)).toEqual({ outcome: 'correct', points: 10 });
    expect(scoreAnswer(q, resolved, 'Nova', 10)).toEqual({ outcome: 'wrong', points: 0 });
  });

  it('top N : points au prorata des participants bien placés', () => {
    const q = { answerType: 'participants' as const, size: 4 };
    const resolved = { status: 'resolved' as const, correct: ['a', 'b', 'c', 'd'] };
    expect(scoreAnswer(q, resolved, ['a', 'b', 'c', 'x'], 20)).toEqual({
      outcome: 'wrong',
      points: 15,
    });
    expect(scoreAnswer(q, resolved, ['d', 'c', 'b', 'a'], 20)).toEqual({
      outcome: 'correct',
      points: 20,
    });
  });
});
