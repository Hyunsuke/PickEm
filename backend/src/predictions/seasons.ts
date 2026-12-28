// Une saison va de septembre à août, comme une année scolaire : « 2026-2027 ».

const FIRST_MONTH = 8; // septembre (janvier = 0)

/** Saison d'un tournoi d'après sa date de début ; null si elle est inconnue. */
export function seasonOf(date: Date | null): string | null {
  if (!date) return null;
  const year = date.getUTCFullYear() - (date.getUTCMonth() < FIRST_MONTH ? 1 : 0);
  return `${year}-${year + 1}`;
}
