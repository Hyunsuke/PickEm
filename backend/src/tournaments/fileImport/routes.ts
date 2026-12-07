// Import d'un fichier CSV ou JSON dans un tournoi interne : aperçu, import, annulation.

import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../../audit.js';
import { currentUser, requireAdmin } from '../../auth.js';
import { HttpError } from '../../errors.js';
import { db } from '../../firebase.js';
import { onResultsChanged } from '../../results/onResultsChanged.js';
import { parse, toDate } from '../../validation.js';
import type { EnginePhase } from '../engine/index.js';
import type { ParticipantDoc } from '../model.js';
import {
  assertInternal,
  chunkedBatch,
  engineFields,
  loadTournament,
  tournamentRef,
  type LoadedTournament,
} from '../store.js';
import { parseCsvImport, parseJsonImport } from './parse.js';
import { planImport } from './plan.js';

export const fileImportRouter = Router({ mergeParams: true });
fileImportRouter.use(requireAdmin);

type Params = { tournamentId: string };

interface ImportDoc {
  at: Date;
  undone: boolean;
  addedParticipantIds: string[];
  matchIdsBefore: string[];
  before: { participants: (ParticipantDoc & { id: string })[]; matches: { id: string }[] };
}

const fileSchema = z.object({
  format: z.enum(['csv', 'json'], { error: 'Format attendu : csv ou json' }),
  content: z.string().min(1, 'Fichier vide').max(2_000_000, 'Fichier trop gros (2 Mo maximum)'),
});

function buildPlan(tournament: LoadedTournament, file: z.infer<typeof fileSchema>) {
  const parsed =
    file.format === 'csv' ? parseCsvImport(file.content) : parseJsonImport(file.content);
  const data = tournament.data;
  return planImport(parsed, {
    started: tournament.matches.length > 0,
    participantType: data.participantType,
    teamSize: data.teamSize,
    customFields: data.customFields ?? [],
    maxParticipants: data.registration.maxParticipants,
    phases: tournament.phases as EnginePhase[],
    matches: tournament.matches,
    participants: tournament.participants,
  });
}

const preview = (plan: ReturnType<typeof buildPlan>) => ({
  errors: plan.errors,
  participantsAdded: plan.add.map((p) => p.name),
  participantsUpdated: plan.update.map((p) => p.name),
  results: plan.results.map(({ location, summary }) => ({ location, summary })),
});

// POST /tournaments/:id/file-imports/preview { format, content } → erreurs ligne par ligne et changements
fileImportRouter.post<Params>('/preview', async (req, res) => {
  const file = parse(fileSchema, req.body);
  const tournament = await loadTournament(req.params.tournamentId);
  assertInternal(tournament);
  res.json(preview(buildPlan(tournament, file)));
});

// POST /tournaments/:id/file-imports { format, content } → importe (refusé s'il reste des erreurs)
fileImportRouter.post<Params>('/', async (req, res) => {
  const admin = currentUser(res);
  const file = parse(fileSchema, req.body);
  const tournament = await loadTournament(req.params.tournamentId);
  assertInternal(tournament);
  const plan = buildPlan(tournament, file);
  if (plan.errors.length > 0) {
    res.status(400).json({
      error: 'Le fichier contient des erreurs : corrigez-les puis réessayez',
      ...preview(plan),
    });
    return;
  }

  const ref = tournamentRef(tournament.id);
  const importRef = db.collection('fileImports').doc();
  const batch = chunkedBatch();
  const addedIds: string[] = [];

  for (const row of plan.add) {
    const doc = ref.collection('participants').doc();
    addedIds.push(doc.id);
    const participant: ParticipantDoc = {
      name: row.name,
      seed: row.seed,
      placement: null,
      status: 'registered',
      memberIds: [],
      captainId: null,
      members: row.members.map((name, i) => ({
        userId: null,
        name,
        role: i < (tournament.data.teamSize?.min ?? 1) ? 'starter' : 'sub',
      })),
      fields: row.fields,
      registeredAt: new Date(),
      checkedInAt: null,
    };
    batch.set(doc, participant as never);
  }
  for (const row of plan.update) {
    batch.set(
      ref.collection('participants').doc(row.id),
      { name: row.name, seed: row.seed, fields: row.fields },
      { merge: true },
    );
  }
  const changedMatches = new Set(plan.results.map((r) => r.matchId));
  for (const match of plan.matches) {
    const before = tournament.matches.find((m) => m.id === match.id);
    if (before && JSON.stringify(engineFields(before)) !== JSON.stringify(engineFields(match))) {
      changedMatches.add(match.id);
      batch.set(ref.collection('matches').doc(match.id), engineFields(match), { merge: true });
    }
  }

  // Sauvegarde de l'état d'avant, pour pouvoir annuler.
  batch.set(importRef, {
    tournamentId: tournament.id,
    by: admin.uid,
    at: new Date(),
    format: file.format,
    undone: false,
    addedParticipantIds: addedIds,
    matchIdsBefore: tournament.matches.map((m) => m.id),
    before: {
      participants: tournament.participants.filter((p) => plan.update.some((u) => u.id === p.id)),
      matches: tournament.matches.filter((m) => changedMatches.has(m.id)).map(engineFields),
    },
    summary: preview(plan),
  });
  await batch.commit();
  await audit('file_import', admin.uid, tournament.id, {
    importId: importRef.id,
    participantsAdded: plan.add.length,
    participantsUpdated: plan.update.length,
    results: plan.results.length,
  });
  // Même mécanique qu'une saisie : arbre, qualifiés, puis pronostics et classements.
  if (plan.results.length > 0) await onResultsChanged(tournament.id, admin.uid);
  res.status(201).json({ importId: importRef.id, ...preview(plan) });
});

// POST /tournaments/:id/file-imports/:importId/undo → annule le dernier import
fileImportRouter.post<Params & { importId: string }>('/:importId/undo', async (req, res) => {
  const admin = currentUser(res);
  const tournament = await loadTournament(req.params.tournamentId);
  assertInternal(tournament);
  const imports = await db
    .collection('fileImports')
    .where('tournamentId', '==', tournament.id)
    .get();
  const latest = imports.docs
    .map((d) => ({ id: d.id, ...(d.data() as ImportDoc) }))
    .filter((d) => !d.undone)
    .sort((a, b) => +toDate(b.at)! - +toDate(a.at)!)[0];
  if (!latest || latest.id !== req.params.importId) {
    throw new HttpError(409, 'Seul le dernier import non annulé peut être annulé');
  }
  const before = latest.before;
  const added = latest.addedParticipantIds;
  if (added.length > 0 && tournament.matches.length > 0) {
    throw new HttpError(
      409,
      'Le tournoi a été lancé depuis cet import : les participants ne peuvent plus être retirés',
    );
  }

  const ref = tournamentRef(tournament.id);
  const batch = chunkedBatch();
  for (const id of added) batch.delete(ref.collection('participants').doc(id));
  // Matchs créés après l'import (rondes suisses suivantes) : ils seront regénérés au besoin.
  const existedBefore = new Set(latest.matchIdsBefore);
  for (const match of tournament.matches) {
    if (!existedBefore.has(match.id)) batch.delete(ref.collection('matches').doc(match.id));
  }
  for (const { id, ...participant } of before.participants) {
    batch.set(ref.collection('participants').doc(id), participant, { merge: true });
  }
  for (const { id, ...match } of before.matches) {
    batch.set(ref.collection('matches').doc(id), match, { merge: true });
  }
  batch.set(
    db.collection('fileImports').doc(latest.id),
    { undone: true, undoneAt: new Date() },
    { merge: true },
  );
  await batch.commit();
  await audit('file_import_undo', admin.uid, tournament.id, { importId: latest.id });
  if (before.matches.length > 0) await onResultsChanged(tournament.id, admin.uid);
  res.json({ ok: true });
});
