import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { HttpError } from '../src/errors.js';
import { parse, toDate } from '../src/validation.js';

describe('parse', () => {
  const schema = z.object({
    name: z.string().min(3, 'Au moins 3 caractères'),
    team: z.object({ max: z.number().int() }),
  });

  it('renvoie les données valides', () => {
    expect(parse(schema, { name: 'Alpha', team: { max: 5 } })).toEqual({
      name: 'Alpha',
      team: { max: 5 },
    });
  });

  it('erreur 400 avec un message par champ (chemin complet)', () => {
    try {
      parse(schema, { name: 'A', team: { max: 'x' } });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(HttpError);
      const e = error as HttpError;
      expect(e.status).toBe(400);
      expect(e.message).toBe('Champ « name » : Au moins 3 caractères');
      expect(Object.keys(e.fields!)).toEqual(['name', 'team.max']);
    }
  });
});

describe('toDate', () => {
  it('accepte une Date, un Timestamp Firestore ou rien', () => {
    const date = new Date('2027-01-20T18:00:00Z');
    expect(toDate(date)).toBe(date);
    expect(toDate({ toDate: () => date })).toBe(date);
    expect(toDate(null)).toBeNull();
  });
});
