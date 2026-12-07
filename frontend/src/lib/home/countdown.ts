/**
 * Texte d'un compte à rebours avant le verrouillage d'un pronostic.
 * - moins d'une heure : « 14:08 » (minutes:secondes)
 * - moins d'un jour : « 3 h 05 »
 * - au-delà : « 2 j »
 * - temps écoulé : null (l'appelant affiche « Verrouillé »)
 */
export function formatCountdown(remainingMs: number): string | null {
  if (remainingMs <= 0) return null;

  const totalSeconds = Math.ceil(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  if (days >= 1) return `${days} j`;
  if (hours >= 1) return `${hours} h ${pad(minutes)}`;
  return `${pad(minutes)}:${pad(seconds)}`;
}

/** Moins de 15 minutes : le compte à rebours passe en accent. */
export const isUrgent = (remainingMs: number) => remainingMs > 0 && remainingMs < 15 * 60_000;
