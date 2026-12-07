// Jeux et statistiques relevées à chaque manche (admin).
// Les statistiques alimentent les Pick'em : leur `key` est celle qu'on retrouve dans
// `matches.games[].stats` (voir docs/technique/modele-donnees.md).

import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin } from '../auth.js';
import { HttpError } from '../errors.js';
import { db } from '../firebase.js';
import { parse } from '../validation.js';

export const gamesRouter = Router();
gamesRouter.use(requireAdmin);

export const statSchema = z
  .object({
    key: z
      .string()
      .regex(/^[a-z][a-z0-9_]*$/, 'Clé en minuscules, chiffres et _ uniquement (ex. « kills »)')
      .max(30),
    label: z.string().trim().min(1, 'Libellé obligatoire').max(60),
    type: z.enum(['choice', 'number', 'boolean'], {
      error: 'Type attendu : liste de choix, nombre ou oui/non',
    }),
    choices: z.array(z.string().trim().min(1).max(60)).max(300).default([]),
  })
  .refine((stat) => stat.type !== 'choice' || stat.choices.length > 0, {
    message: 'Une liste de choix doit contenir au moins un choix',
    path: ['choices'],
  });

export const gameSchema = z
  .object({
    name: z.string().trim().min(1, 'Nom du jeu obligatoire').max(80),
    kind: z.enum(['esport', 'board', 'sport', 'other']).default('esport'),
    stats: z.array(statSchema).max(30).default([]),
  })
  .refine((game) => new Set(game.stats.map((s) => s.key)).size === game.stats.length, {
    message: 'Deux statistiques ont la même clé',
    path: ['stats'],
  });

export type GameDefinition = z.infer<typeof gameSchema>;

// POST /games → { id }
gamesRouter.post('/', async (req, res) => {
  const game = parse(gameSchema, req.body);
  const ref = await db.collection('games').add({ ...game, createdAt: new Date() });
  res.status(201).json({ id: ref.id });
});

// PUT /games/:id → remplace la définition du jeu
gamesRouter.put('/:id', async (req, res) => {
  const game = parse(gameSchema, req.body);
  const ref = db.collection('games').doc(req.params.id);
  if (!(await ref.get()).exists) throw new HttpError(404, 'Jeu introuvable');
  await ref.set({ ...game, updatedAt: new Date() }, { merge: true });
  res.json({ id: ref.id });
});

// DELETE /games/:id → seulement si aucun tournoi ne l'utilise
gamesRouter.delete('/:id', async (req, res) => {
  const ref = db.collection('games').doc(req.params.id);
  if (!(await ref.get()).exists) throw new HttpError(404, 'Jeu introuvable');
  const used = await db.collection('tournaments').where('gameId', '==', ref.id).limit(1).get();
  if (!used.empty) {
    throw new HttpError(409, 'Ce jeu est utilisé par au moins un tournoi : supprimez-les d’abord');
  }
  await ref.delete();
  res.status(204).end();
});
