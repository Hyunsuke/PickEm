// Test de charge : N spectateurs répondent à un Pick'em, puis pronostiquent chaque match juste
// avant son début, tous en même temps (au plus C requêtes en vol). Mesure le temps de réponse
// de l'API et le délai de mise à jour après un résultat : toute la chaîne (arbre, Pick'em,
// points des N pronostics, classements du tournoi et général).
// Usage : npm run simulate:load -- [--spectators 1000] [--concurrency 200]
// L'API doit tourner. Résultats à reporter dans docs/technique/tests-de-charge.md.
import 'dotenv/config';
import { parseArgs } from 'node:util';
import { accounts, checkApi } from '../simulator/accounts.js';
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
  await accounts('spectator', total); // crée les comptes manquants (réutilisés ensuite)
  console.log(`  prêts en ${Math.round((performance.now() - started) / 1000)} s`);

  const begin = performance.now();
  const t = await simulateTournament({
    format: 'single_elimination',
    // 4 joueurs = 3 matchs : chaque match reçoit N pronostics (quotas Firestore).
    players: 4,
    spectators: total,
    concurrency,
    nameSpectators: false,
    speed: 'fast',
    visibility: 'invite', // pas listé publiquement
    name: `[Test de charge] ${total} spectateurs`,
    questions: ['count-forfeits'],
    log: (message) => console.log(`  ${message}`),
  });
  const seconds = (performance.now() - begin) / 1000;

  console.log(`
Spectateurs : ${total}, ${concurrency} requêtes simultanées (durée totale ${Math.round(seconds)} s)
Réponses Pick'em (${t.answerTimes.length}) : ${summary(t.answerTimes)}
Pronostics (${t.predictionTimes.length}, ${total} par match) : ${summary(t.predictionTimes)}
Résultats de match (${t.played}) : ${summary(t.resultTimes)}
  = délai de mise à jour des classements après un résultat (${total} pronostics notés)
  dernier résultat (fin du tournoi + Pick'em) : ${Math.round(t.resultTimes.at(-1)!)} ms`);
  process.exit(0);
} catch (error) {
  console.error(`✗ ${(error as Error).message}`);
  process.exit(1);
}
