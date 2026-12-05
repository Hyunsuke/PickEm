// Importe les tournois start.gg de la démo (données publiques, terminés).
// Usage : npm run import-demo
import 'dotenv/config';
import { importTournament } from '../imports/sync.js';

// Choisis car terminés, de taille raisonnable et avec les personnages joués (pour les Pick'em).
const DEMO_EVENTS = [
  { id: '1767517', name: 'Smash & Chill #30 (3 poules puis double élimination, 20 joueurs)' },
  { id: '1766075', name: 'Power Grid 10 (double élimination, 27 joueurs)' },
];

for (const event of DEMO_EVENTS) {
  console.log(`Import de ${event.name}…`);
  const tournamentId = await importTournament('startgg', event.id);
  console.log(`  → tournaments/${tournamentId}`);
}
process.exit(0);
