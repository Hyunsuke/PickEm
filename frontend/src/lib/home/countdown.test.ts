import { describe, it, expect } from 'vitest';
import { formatCountdown, isUrgent } from './countdown.ts';

const MIN = 60_000;

describe('formatCountdown', () => {
  it('affiche minutes et secondes sous une heure', () => {
    expect(formatCountdown(14 * MIN + 8_000)).toBe('14:08');
  });

  it('arrondit à la seconde supérieure pour ne jamais afficher 00:00 trop tôt', () => {
    expect(formatCountdown(400)).toBe('00:01');
  });

  it('affiche heures et minutes sous un jour', () => {
    expect(formatCountdown(3 * 60 * MIN + 5 * MIN)).toBe('3 h 05');
  });

  it('affiche les jours au-delà', () => {
    expect(formatCountdown(2 * 24 * 60 * MIN + MIN)).toBe('2 j');
  });

  it('renvoie null une fois l’heure passée', () => {
    expect(formatCountdown(0)).toBeNull();
    expect(formatCountdown(-5_000)).toBeNull();
  });
});

describe('isUrgent', () => {
  it('signale les 15 dernières minutes', () => {
    expect(isUrgent(14 * MIN)).toBe(true);
    expect(isUrgent(20 * MIN)).toBe(false);
    expect(isUrgent(0)).toBe(false);
  });
});
