// Test de charge : N spectateurs répondent en même temps à un Pick'em, puis le tournoi est
// joué. Mesure le temps de réponse de l'API et le délai de mise à jour après un résultat
// (toute la chaîne : arbre, Pick'em, avec les N réponses à corriger).
// Usage : npm run simulate:load -- [--spectators 1000] [--concurrency 200]
// L'API doit tourner. Résultats à reporter dans docs/technique/tests-de-charge.md.
import 'dotenv/config';
import { parseArgs } from 'node:util';
import { accounts, call, checkApi } from '../simulator/accounts.js';
import { mapLimit } from '../simulator/mapLimit.js';
import { simulateTournament } from '../simulator/run.js';

const { values } = parseArgs({
  options: {
    spectators: { type: 'string', default: '1000' },
    concurrency: { type: 'string', default: '200' },
  },
});
const total = Number(values.spectators);
const concurrency = Number(values.concurrency);

/** Médiane, 95e centile et maximum, en millisecondes. */
function summary(times: number[]) {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (q: number) =>
    Math.round(sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!);
  return `médiane ${at(0.5)} ms · 95e centile ${at(0.95)} ms · max ${at(1)} ms`;
}

try {
  await checkApi();
  console.log(`Connexion de ${total} spectateurs générés…`);
  const started = performance.now();
  const spectators = await accounts('spectator', total);
  console.log(`  prêts en ${Math.round((performance.now() - started) / 1000)} s`);

  let report = '';
  const tournament = await simulateTournament({
    format: 'single_elimination',
    players: 8,
    spectators: 0,
    speed: 'fast',
    visibility: 'invite', // pas listé publiquement
    name: `[Test de charge] ${total} spectateurs`,
    questions: ['count-forfeits'],
    log: (message) => console.log(`  ${message}`),
    beforeStart: async ({ id }) => {
      // Tous les spectateurs répondent « en même temps » (au plus `concurrency` en vol).
      const times: number[] = [];
      let errors = 0;
      const begin = performance.now();
      await mapLimit(spectators, concurrency, async (spectator) => {
        const before = performance.now();
        try {
          await call(spectator, 'PUT', `/tournaments/${id}/pickems/count-forfeits/answer`, {
            answer: Math.floor(Math.random() * 3),
          });
        } catch {
          errors++;
        }
        times.push(performance.now() - before);
      });
      const seconds = (performance.now() - begin) / 1000;
      report += `Réponses : ${total} spectateurs, ${concurrency} requêtes simultanées\n`;
      report += `  ${summary(times)}\n`;
      report += `  débit ${Math.round(total / seconds)} réponses/s · erreurs ${errors}\n`;
    },
  });

  const last = tournament.resultTimes.at(-1)!;
  report += `Résultats de match (${tournament.played}) : ${summary(tournament.resultTimes)}\n`;
  report += `  dernier résultat (fin du tournoi + correction des ${total} réponses) : ${Math.round(last)} ms\n`;
  console.log(`\n${report}`);
  process.exit(0);
} catch (error) {
  console.error(`✗ ${(error as Error).message}`);
  process.exit(1);
}
