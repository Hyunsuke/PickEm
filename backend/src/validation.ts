// Validation des données reçues par l'API, avec des messages en français liés aux champs.

import { z } from 'zod';
import { HttpError } from './errors.js';

z.config(z.locales.fr());

/**
 * Valide `data` avec `schema`. En cas d'erreur, lève une HttpError 400 dont `fields`
 * associe chaque champ fautif (ex. "teamSize.max") à son message, pour l'afficher
 * à côté du bon champ dans le formulaire.
 */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const path = issue.path.join('.') || '_';
    fields[path] ??= issue.message;
  }
  const first = Object.entries(fields)[0]!;
  throw new HttpError(
    400,
    first[0] === '_' ? first[1] : `Champ « ${first[0]} » : ${first[1]}`,
    fields,
  );
}

/** Date reçue en texte ISO (ex. "2027-01-20T18:00:00Z"). */
export const isoDate = z.coerce.date({ error: 'Date invalide, format attendu : 2027-01-20T18:00' });

/** Convertit une date lue dans Firestore (Timestamp) ou en mémoire (Date). */
export function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof (value as { toDate?: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  return new Date(value as string);
}
