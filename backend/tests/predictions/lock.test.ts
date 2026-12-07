import { describe, it, expect } from 'vitest';
import { isMatchLocked, isPhaseLocked, phaseLockAt } from '../../src/predictions/lock.js';
import { match } from './helpers.js';

const start = new Date('2027-01-20T20:00:00Z');
const before = new Date('2027-01-20T19:59:59Z');

describe('verrouillage d’un match', () => {
  it('reste ouvert avant l’heure de début', () => {
    expect(isMatchLocked(match({ startAt: start }), before)).toBe(false);
  });

  it('se ferme pile à l’heure de début', () => {
    expect(isMatchLocked(match({ startAt: start }), start)).toBe(true);
  });

  it('se ferme si le match démarre en avance', () => {
    expect(isMatchLocked(match({ startAt: start, status: 'ongoing' }), before)).toBe(true);
  });

  it('reste ouvert tant qu’aucun horaire n’est fixé', () => {
    expect(isMatchLocked(match({ startAt: null }), before)).toBe(false);
  });

  it('est fermé une fois le match terminé', () => {
    expect(isMatchLocked(match({ startAt: null, status: 'finished' }), before)).toBe(true);
  });
});

describe('verrouillage d’une phase (arbre complet)', () => {
  const phase = [
    match({ id: 'a', startAt: new Date('2027-01-20T21:00:00Z') }),
    match({ id: 'b', startAt: start }),
  ];

  it('se ferme au début du premier match de la phase', () => {
    expect(phaseLockAt(phase)).toEqual(start);
    expect(isPhaseLocked(phase, before)).toBe(false);
    expect(isPhaseLocked(phase, start)).toBe(true);
  });

  it('n’a pas d’heure de verrouillage sans horaire', () => {
    expect(phaseLockAt([match({ startAt: null })])).toBeNull();
  });
});
