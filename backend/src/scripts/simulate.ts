// Simule un tournoi interne de bout en bout, en passant par l'API (qui doit tourner).
// Usage : npm run simulate -- [--format swiss] [--players 16] [--spectators 20]
//                             [--speed fast|live] [--start-in 5] [--window 60]
//                             [--team-size 3] [--mode match|bracket|both]
// Formats : single_elimination, double_elimination, round_robin, swiss, ffa.
import 'dotenv/config';
import { parseArgs } from 'node:util';
import { checkApi } from '../simulator/accounts.js';
import type { PredictionMode } from '../predictions/modes.js';
import { FORMAT_NAMES, simulateTournament, type SimFormat } from '../simulator/run.js';

const { values } = parseArgs({
  options: {
    format: { type: 'string', default: 'double_elimination' },
    players: { type: 'string', default: '16' },
    'team-size': { type: 'string' },
    mode: { type: 'string' },
    spectators: { type: 'string', default: '20' },
    speed: { type: 'string', default: 'fast' },
    'start-in': { type: 'string' },
    window: { type: 'string' },
  },
});

if (!(values.format in FORMAT_NAMES)) {
  console.error(
    `Format inconnu : ${values.format}. Formats : ${Object.keys(FORMAT_NAMES).join(', ')}`,
  );
  process.exit(1);
}
if (values.speed !== 'fast' && values.speed !== 'live') {
  console.error('Vitesse : fast (accéléré) ou live (temps réel)');
  process.exit(1);
}

if (values.mode && !['match', 'bracket', 'both'].includes(values.mode)) {
  console.error('Mode de pronostic : match, bracket (arbre complet) ou both (les deux)');
  process.exit(1);
}

try {
  await checkApi();
  await simulateTournament({
    format: values.format as SimFormat,
    players: Number(values.players),
    teamSize: values['team-size'] ? Number(values['team-size']) : undefined,
    predictionMode: values.mode as PredictionMode | undefined,
    spectators: Number(values.spectators),
    speed: values.speed,
    startInMinutes: values['start-in'] ? Number(values['start-in']) : undefined,
    predictionWindowSeconds: values.window ? Number(values.window) : undefined,
  });
  process.exit(0);
} catch (error) {
  console.error(`✗ ${(error as Error).message}`);
  process.exit(1);
}
