import type { NextFunction, Request, Response } from 'express';
import { auth } from './firebase.js';
import { HttpError } from './errors.js';
import { secondsToWait } from './security.js';

export type Role = 'admin' | 'player' | 'spectator';

export interface CurrentUser {
  uid: string;
  role: Role;
  email: string | null;
}

// Comptes suspendus depuis le démarrage. Firebase refuse déjà leurs nouvelles connexions, mais un
// jeton émis avant la suspension reste valable jusqu'à 1 h : l'API le refuse grâce à cette liste.
// En mémoire, donc valable pour un seul serveur (comme oneAtATime).
const suspended = new Set<string>();
const isSuspended = (uid: string) => suspended.has(uid);
export const markSuspended = (uid: string, value: boolean) =>
  value ? suspended.add(uid) : suspended.delete(uid);

/**
 * Vérifie le jeton Firebase envoyé par le client : `Authorization: Bearer <idToken>`.
 * Le rôle est un custom claim Firebase : `role: 'admin' | 'player' | 'spectator'`.
 * Un compte sans rôle (inscription pas encore terminée) est traité comme spectateur.
 */
async function identify(req: Request, res: Response): Promise<CurrentUser | null> {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  if (!token) {
    res.status(401).json({ error: 'Connexion requise' });
    return null;
  }
  try {
    const decoded = await auth.verifyIdToken(token);
    const user: CurrentUser = {
      uid: decoded.uid,
      role: (decoded.role as Role | undefined) ?? 'spectator',
      email: decoded.email ?? null,
    };
    if (isSuspended(user.uid)) {
      res.status(403).json({ error: 'Compte suspendu : contactez un administrateur' });
      return null;
    }
    // Un admin n'est pas limité : saisie en série, simulateur.
    const wait = user.role === 'admin' ? 0 : secondsToWait(user.uid);
    if (wait > 0) {
      res
        .status(429)
        .set('Retry-After', String(wait))
        .json({ error: `Trop de requêtes : réessayez dans ${wait} s` });
      return null;
    }
    res.locals.user = user;
    return user;
  } catch {
    res.status(401).json({ error: 'Session invalide ou expirée, reconnectez-vous' });
    return null;
  }
}

/** Réserve une route aux utilisateurs connectés (tous rôles). */
export async function requireUser(req: Request, res: Response, next: NextFunction) {
  if (await identify(req, res)) next();
}

/** Réserve une route aux administrateurs. */
export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const user = await identify(req, res);
  if (!user) return;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Réservé aux administrateurs' });
    return;
  }
  next();
}

/** Utilisateur connecté, dans une route protégée par requireUser ou requireAdmin. */
export function currentUser(res: Response): CurrentUser {
  const user = res.locals.user as CurrentUser | undefined;
  if (!user) throw new HttpError(401, 'Connexion requise');
  return user;
}
