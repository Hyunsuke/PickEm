import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { db } from './firebase.js';
import { HttpError } from './errors.js';
import { gamesRouter } from './games/routes.js';
import { importsRouter } from './imports/routes.js';
import { pickemsRouter } from './pickems/routes.js';
import { predictionsRouter } from './predictions/routes.js';
import { tournamentsRouter } from './tournaments/routes.js';
import { usersRouter } from './users/routes.js';

export const app = express();
app.use(cors());
// 1 Mo : laisse passer une pièce jointe de litige (500 Ko, un peu plus une fois encodée).
app.use(express.json({ limit: '1mb' }));

app.get('/health', async (_req, res) => {
  await db.collection('health').doc('ping').set({ at: new Date() });
  res.json({ ok: true });
});

app.use('/imports', importsRouter);
app.use('/games', gamesRouter);
app.use('/tournaments/:tournamentId/pickems', pickemsRouter);
app.use('/tournaments/:tournamentId/predictions', predictionsRouter);
app.use('/tournaments', tournamentsRouter);
app.use(usersRouter);

// Gestionnaire d'erreurs : une HttpError garde son code, le reste devient une erreur 500.
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof HttpError) {
    res
      .status(error.status)
      .json({ error: error.message, ...(error.fields ? { fields: error.fields } : {}) });
    return;
  }
  console.error(error);
  res.status(500).json({ error: 'Erreur interne du serveur' });
});
