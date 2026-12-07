// Import d'un fichier CSV ou JSON dans un tournoi interne : aperçu.

import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin } from '../../auth.js';
import { parse } from '../../validation.js';
import type { EnginePhase } from '../engine/index.js';
import { assertInternal, loadTournament, type LoadedTournament } from '../store.js';
import { parseCsvImport, parseJsonImport } from './parse.js';
import { planImport } from './plan.js';

export const fileImportRouter = Router({ mergeParams: true });
fileImportRouter.use(requireAdmin);

type Params = { tournamentId: string };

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
