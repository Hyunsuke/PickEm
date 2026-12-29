import 'dotenv/config';
import { join } from 'node:path';
import express from 'express';
import { app } from './app.js';
import { startPeriodicSync } from './imports/sync.js';
import { securityHeaders } from './security.js';

const port = Number(process.env.PORT ?? 3000);
// WEB_DIR : dossier du site construit (production, image Docker). Absent en développement.
const webDir = process.env.WEB_DIR;

if (webDir) {
  // Production : une seule origine. L'API répond sous /api, le site sur tout le reste.
  const server = express();
  server.disable('x-powered-by');
  server.use(securityHeaders);
  server.use('/api', app);
  server.use(express.static(webDir));
  // Pages du site (routeur côté navigateur) : toute autre adresse renvoie index.html.
  server.get('/{*path}', (_req, res) => res.sendFile(join(webDir, 'index.html')));
  server.listen(port, () => console.log(`Plateforme sur http://localhost:${port}`));
} else {
  app.listen(port, () => console.log(`API sur http://localhost:${port}`));
}
startPeriodicSync();
