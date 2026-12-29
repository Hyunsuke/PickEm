// Crée les 4 tournois internes de la démo (ronde suisse, double élimination, FFA, équipes), joués
// par le simulateur, avec leurs Pick'em résolus. Relancer ne crée pas de doublons.
// Usage : npm run simulate:demo (l'API doit tourner)
import 'dotenv/config';
import { db } from '../firebase.js';
import { checkApi } from '../simulator/accounts.js';
import { deleteTournamentData } from '../simulator/clean.js';
import { simulateTournament, type SimOptions } from '../simulator/run.js';

const DEMO: Pick<
  SimOptions & { name: string },
  'name' | 'format' | 'players' | 'teamSize' | 'predictionMode'
>[] = [
  { name: '[Démo] Ronde suisse — Arène Fictive', format: 'swiss', players: 16 },
  { name: '[Démo] Double élimination — Arène Fictive', format: 'double_elimination', players: 16 },
  { name: '[Démo] FFA — Arène Fictive', format: 'ffa', players: 16 },
  {
    name: '[Démo] Équipes de 3 — Arène Fictive',
    format: 'single_elimination',
    players: 8,
    teamSize: 3,
    predictionMode: 'both',
  },
];

try {
  await checkApi();
  for (const [index, demo] of DEMO.entries()) {
    const existing = await db
      .collection('tournaments')
      .where('name', '==', demo.name)
      .limit(1)
      .get();
    const found = existing.docs[0];
    if (found?.data().status === 'finished') {
      console.log(`✔ Déjà présent : ${demo.name}`);
      continue;
    }
    // Reste d'une simulation interrompue : on le supprime au lieu de créer un doublon.
    if (found) await deleteTournamentData(found.id);
    console.log(`▶ ${demo.name}`);
    await simulateTournament({
      ...demo,
      spectators: 20,
      speed: 'fast',
      seed: index + 1,
      log: (message) => console.log(`  ${message}`),
    });
  }
  process.exit(0);
} catch (error) {
  console.error(`✗ ${(error as Error).message}`);
  process.exit(1);
}
