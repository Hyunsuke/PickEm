import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { HttpError } from './errors.js';
import { gamesRouter } from './games/routes.js';
import { groupsRouter } from './groups/routes.js';
import { importsRouter } from './imports/routes.js';
import { pickemsRouter } from './pickems/routes.js';
import { predictionsRouter } from './predictions/routes.js';
import { securityHeaders } from './security.js';
import { tournamentsRouter } from './tournaments/routes.js';
import { usersRouter } from './users/routes.js';

export const app = express();
app.disable('x-powered-by');
app.use(securityHeaders);
app.use(cors());
// 1 Mo : laisse passer une pièce jointe de litige (500 Ko, un peu plus une fois encodée).
app.use(express.json({ limit: '1mb' }));

// Route publique : elle ne touche pas à Firestore, sinon n'importe qui pourrait épuiser le quota.
app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/imports', importsRouter);
app.use('/games', gamesRouter);
app.use('/groups', groupsRouter);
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
