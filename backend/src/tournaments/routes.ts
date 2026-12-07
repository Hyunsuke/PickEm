// Tournois internes : création, modification, étapes, duplication et modèles.

import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { currentUser, requireAdmin } from '../auth.js';
import { HttpError } from '../errors.js';
import { db } from '../firebase.js';
import { parse } from '../validation.js';
import { phasesSchema, tournamentSchema } from './model.js';
import { registrationsRouter } from './registrations.js';
import { assertInternal, loadTournament, tournamentRef } from './store.js';

export const tournamentsRouter = Router();
tournamentsRouter.use('/:tournamentId', registrationsRouter);

async function gameName(gameId: string) {
  const game = await db.collection('games').doc(gameId).get();
  if (!game.exists) {
    throw new HttpError(400, 'Champ « gameId » : jeu introuvable', { gameId: 'Jeu introuvable' });
  }
  return String(game.data()!.name);
}

/** Les champs communs à tous les tournois (voir connectors/types.ts) + la configuration. */
async function tournamentDoc(config: z.infer<typeof tournamentSchema>) {
  return {
    ...config,
    game: await gameName(config.gameId),
    source: 'internal',
    readOnly: false,
    externalId: null,
    sourceUrl: null,
    lastSyncedAt: null,
    syncError: null,
  };
}

async function setInviteCode(tournamentId: string, visibility: string) {
  const secret = db.collection('tournamentSecrets').doc(tournamentId);
  if (visibility !== 'invite') {
    await secret.delete();
    return null;
  }
  const existing = (await secret.get()).data()?.inviteCode as string | undefined;
  const inviteCode = existing ?? randomBytes(6).toString('base64url');
  await secret.set({ inviteCode });
  return inviteCode;
}

// POST /tournaments → { id, inviteCode }
tournamentsRouter.post('/', requireAdmin, async (req, res) => {
  const user = currentUser(res);
  const config = parse(tournamentSchema, req.body);
  const ref = db.collection('tournaments').doc();
  await ref.set({
    ...(await tournamentDoc(config)),
    status: 'upcoming',
    createdBy: user.uid,
    createdAt: new Date(),
  });
  const inviteCode = await setInviteCode(ref.id, config.visibility);
  res.status(201).json({ id: ref.id, inviteCode });
});

// GET /tournaments/:id/admin → infos réservées à l'admin (code d'invitation)
tournamentsRouter.get<{ tournamentId: string }>(
  '/:tournamentId/admin',
  requireAdmin,
  async (req, res) => {
    const secret = await db.collection('tournamentSecrets').doc(req.params.tournamentId).get();
    res.json({ inviteCode: secret.data()?.inviteCode ?? null });
  },
);

// PUT /tournaments/:id → remplace la configuration
tournamentsRouter.put<{ tournamentId: string }>(
  '/:tournamentId',
  requireAdmin,
  async (req, res) => {
    const tournament = await loadTournament(req.params.tournamentId);
    assertInternal(tournament);
    const config = parse(tournamentSchema, req.body);
    if (tournament.data.status !== 'upcoming') {
      const locked = ['participantType', 'teamSize'] as const;
      for (const key of locked) {
        if (JSON.stringify(config[key]) !== JSON.stringify(tournament.data[key])) {
          throw new HttpError(409, 'Tournoi lancé : le type de participants ne peut plus changer', {
            [key]: 'Modifiable seulement avant le lancement',
          });
        }
      }
    }
    await tournamentRef(tournament.id).set(await tournamentDoc(config), { merge: true });
    const inviteCode = await setInviteCode(tournament.id, config.visibility);
    res.json({ id: tournament.id, inviteCode });
  },
);

// DELETE /tournaments/:id → seulement avant le lancement
tournamentsRouter.delete<{ tournamentId: string }>(
  '/:tournamentId',
  requireAdmin,
  async (req, res) => {
    const tournament = await loadTournament(req.params.tournamentId);
    assertInternal(tournament);
    if (tournament.matches.length > 0) {
      throw new HttpError(409, 'Tournoi déjà lancé : il ne peut plus être supprimé');
    }
    const ref = tournamentRef(tournament.id);
    const batch = db.batch();
    for (const phase of tournament.phases) batch.delete(ref.collection('phases').doc(phase.id));
    for (const p of tournament.participants) batch.delete(ref.collection('participants').doc(p.id));
    batch.delete(db.collection('tournamentSecrets').doc(tournament.id));
    batch.delete(ref);
    await batch.commit();
    res.status(204).end();
  },
);

// PUT /tournaments/:id/phases [étapes] → remplace les étapes (avant le lancement)
tournamentsRouter.put<{ tournamentId: string }>(
  '/:tournamentId/phases',
  requireAdmin,
  async (req, res) => {
    const tournament = await loadTournament(req.params.tournamentId);
    assertInternal(tournament);
    if (tournament.matches.length > 0) {
      throw new HttpError(409, 'Tournoi déjà lancé : les étapes ne peuvent plus changer');
    }
    const phases = parse(phasesSchema, req.body);
    const ref = tournamentRef(tournament.id);
    const ids = phases.map((_, index) => `phase${index + 1}`);

    const batch = db.batch();
    for (const old of tournament.phases) batch.delete(ref.collection('phases').doc(old.id));
    phases.forEach((phase, index) => {
      batch.set(ref.collection('phases').doc(ids[index]!), {
        name: phase.name,
        order: index + 1,
        format: phase.format,
        settings: phase.settings,
        qualification: phase.qualification
          ? {
              fromPhaseId: ids[phase.qualification.fromPhase]!,
              perGroup: phase.qualification.perGroup,
              pairing: phase.qualification.pairing,
            }
          : null,
        status: 'pending',
      });
    });
    await batch.commit();
    res.json({ phaseIds: ids });
  },
);

// POST /tournaments/:id/duplicate { name, startAt?, asTemplate? } → { id }
// Copie la configuration et les étapes, sans les participants ni les matchs.
// Créer un tournoi « à partir d'un modèle » = dupliquer un modèle.
tournamentsRouter.post<{ tournamentId: string }>(
  '/:tournamentId/duplicate',
  requireAdmin,
  async (req, res) => {
    const user = currentUser(res);
    const source = await loadTournament(req.params.tournamentId);
    assertInternal(source);
    const body = parse(
      z.object({
        name: z.string().trim().min(3, 'Le nom doit faire au moins 3 caractères').max(120),
        startAt: z.coerce.date().optional(),
        asTemplate: z.boolean().default(false),
      }),
      req.body,
    );

    const keep: string[] = [
      'gameId',
      'game',
      'startAt',
      'endAt',
      'location',
      'visibility',
      'description',
      'rules',
      'participantType',
      'teamSize',
      'registration',
      'customFields',
      'checkIn',
      'source',
      'readOnly',
      'externalId',
      'sourceUrl',
      'lastSyncedAt',
      'syncError',
    ];
    const data = source.data as unknown as Record<string, unknown>;
    const copy = Object.fromEntries(keep.map((key) => [key, data[key] ?? null]));
    const ref = db.collection('tournaments').doc();
    const batch = db.batch();
    batch.set(ref, {
      ...copy,
      name: body.name,
      ...(body.startAt ? { startAt: body.startAt } : {}),
      isTemplate: body.asTemplate,
      status: 'upcoming',
      createdBy: user.uid,
      createdAt: new Date(),
    });
    for (const { id, status: _status, ...phase } of source.phases) {
      batch.set(ref.collection('phases').doc(id), { ...phase, status: 'pending' });
    }
    await batch.commit();
    await setInviteCode(ref.id, String(copy.visibility));
    res.status(201).json({ id: ref.id });
  },
);
