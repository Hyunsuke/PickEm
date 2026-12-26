import { describe, expect, it } from 'vitest';
import type { Timestamp } from 'firebase/firestore';
import type { Match } from '#lib/types.ts';
import { toCardMatch } from './match-card.ts';

const names: Record<string, string> = { a: 'Kestrel', b: 'Brume' };
const nameOf = (id: string | null) => (id ? names[id]! : 'À déterminer');
const at = (date: Date) => ({ toDate: () => date, toMillis: () => date.getTime() }) as Timestamp;

const match = (over: Partial<Match> = {}): Match => ({
  id: 'm1',
  phaseId: 'p',
  group: null,
  round: 2,
  roundName: 'Demi-finale',
  status: 'ongoing',
  winnerId: null,
  forfeit: false,
  bestOf: 5,
  slots: [
    { participantId: 'a', score: 2 },
    { participantId: 'b', score: 1 },
  ],
  ...over,
});

const crowd = {
  total: 100,
  shares: [
    { participantId: 'a', votes: 72, percent: 72 },
    { participantId: 'b', votes: 28, percent: 28 },
  ],
};

describe('toCardMatch', () => {
  it('match en cours : scores, répartition du public, pronostics verrouillés', () => {
    const card = toCardMatch(match(), "Coupe d'hiver", nameOf, crowd);
    expect(card.label).toBe("Coupe d'hiver · Demi-finale · BO5");
    expect(card.live).toBe(true);
    expect(card.teams).toEqual([
      { name: 'Kestrel', score: 2, crowd: 72 },
      { name: 'Brume', score: 1, crowd: 28 },
    ]);
    expect(card.footer).toEqual({
      left: 'Pronostics verrouillés',
      right: '100 pronostics',
      locked: true,
    });
  });

  it('match à venir : pas de score, ouvert jusqu’à son début', () => {
    const card = toCardMatch(
      match({
        status: 'upcoming',
        bestOf: undefined,
        slots: [
          { participantId: 'a', score: 0 },
          { participantId: 'b', score: 0 },
        ],
        startAt: at(new Date(2026, 11, 26, 20, 0)),
      }),
      'Open',
      nameOf,
      undefined,
    );
    expect(card.label).toBe('Open · Demi-finale');
    expect(card.live).toBe(false);
    expect(card.teams.map((t) => t.score)).toEqual([null, null]);
    // Sans pronostic, pas de pourcentage affiché.
    expect(card.teams.every((t) => t.crowd === undefined)).toBe(true);
    expect(card.footer.locked).toBe(false);
    expect(card.footer.left).toBe('Ouvert aux pronostics');
    expect(card.footer.right).toMatch(/^Ferme .*20:00$/);
  });

  it('un seul pronostic : accord au singulier, 0 % pour l’équipe sans vote', () => {
    const card = toCardMatch(match(), 'Open', nameOf, {
      total: 1,
      shares: [{ participantId: 'a', votes: 1, percent: 100 }],
    });
    expect(card.footer.right).toBe('1 pronostic');
    expect(card.teams.map((t) => t.crowd)).toEqual([100, 0]);
  });
});
