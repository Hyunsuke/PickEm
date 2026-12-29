// Protections communes : en-têtes HTTP et limite de requêtes par compte.

import type { NextFunction, Request, Response } from 'express';

/** En-têtes de sécurité, posés sur l'API et sur le site. */
export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.set({
    // Le navigateur respecte le type annoncé (pas d'exécution d'un faux fichier).
    'X-Content-Type-Options': 'nosniff',
    // Pas d'affichage dans la page d'un autre site (clickjacking).
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "frame-ancestors 'none'",
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  });
  next();
}

const WINDOW_MS = 60_000;
// Très au-dessus d’un usage humain ; les comptes du simulateur accéléré restent en dessous.
export const MAX_REQUESTS = 300;

const windows = new Map<string, { start: number; count: number }>();

/**
 * Compte une requête de ce compte et renvoie les secondes à attendre, ou 0 si elle passe.
 * Par compte et non par adresse IP : dans une salle, tout le public partage la même adresse.
 * En mémoire, donc valable pour un seul serveur (comme oneAtATime).
 */
export function secondsToWait(uid: string, now = Date.now()): number {
  let window = windows.get(uid);
  if (!window || now - window.start >= WINDOW_MS) {
    // Une nouvelle fenêtre commence : on en profite pour oublier les comptes inactifs.
    if (windows.size > 10_000) {
      for (const [key, { start }] of windows) if (now - start >= WINDOW_MS) windows.delete(key);
    }
    window = { start: now, count: 0 };
    windows.set(uid, window);
  }
  window.count++;
  return window.count > MAX_REQUESTS ? Math.ceil((window.start + WINDOW_MS - now) / 1000) : 0;
}
