// Routes admin d'import de tournois externes.

import { Router } from 'express';
import { requireAdmin } from '../auth.js';
import { getConnector } from '../connectors/index.js';
import { HttpError } from '../errors.js';
import { importTournament, syncTournament } from './sync.js';

export const importsRouter = Router();
importsRouter.use(requireAdmin);

// GET /imports/search?q=<nom ou URL>&source=startgg
importsRouter.get('/search', async (req, res) => {
  const text = String(req.query.q ?? '').trim();
  const source = String(req.query.source ?? 'startgg');
  if (!text) throw new HttpError(400, 'Indiquez le nom ou l’URL du tournoi (paramètre q)');

  const connector = getConnector(source);
  if (!connector) throw new HttpError(400, `Source inconnue : ${source}`);
  res.json(await connector.search(text));
});

// POST /imports { externalId, source? } → { tournamentId }
importsRouter.post('/', async (req, res) => {
  const { externalId, source = 'startgg' } = req.body ?? {};
  if (typeof externalId !== 'string' || !externalId) {
    throw new HttpError(
      400,
      'externalId manquant : utilisez un externalId renvoyé par la recherche',
    );
  }

  const tournamentId = await importTournament(String(source), externalId);
  res.status(201).json({ tournamentId });
});

// POST /imports/:tournamentId/sync → synchronise tout de suite, sans attendre la synchro auto
importsRouter.post('/:tournamentId/sync', async (req, res) => {
  await syncTournament(req.params.tournamentId);
  res.json({ ok: true });
});
