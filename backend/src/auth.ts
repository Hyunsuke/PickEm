import type { NextFunction, Request, Response } from 'express';
import { auth } from './firebase.js';

/**
 * Réserve une route aux administrateurs.
 * Le client envoie son jeton Firebase : `Authorization: Bearer <idToken>`.
 * Le rôle est un custom claim Firebase : `role: 'admin' | 'player' | 'spectator'`.
 */
export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  if (!token) {
    res.status(401).json({ error: 'Connexion requise' });
    return;
  }

  try {
    const user = await auth.verifyIdToken(token);
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Réservé aux administrateurs' });
      return;
    }
  } catch {
    res.status(401).json({ error: 'Session invalide ou expirée, reconnectez-vous' });
    return;
  }
  next();
}
