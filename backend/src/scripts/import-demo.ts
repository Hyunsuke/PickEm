// Importe les tournois start.gg de la démo (données publiques, terminés), avec leurs Pick'em.
// Usage : npm run import-demo (lancé aussi automatiquement à chaque merge sur main)
import 'dotenv/config';
import { importTournament } from '../imports/sync.js';
import { availableQuestions } from '../pickems/engine.js';
import { loadPickemData, newQuestion, questionsRef, resolvePickems } from '../pickems/store.js';
import { loadTournament } from '../tournaments/store.js';
import { toDate } from '../validation.js';

// Choisis car terminés, de taille raisonnable et avec les personnages joués (pour les Pick'em).
const DEMO_EVENTS = [
  { id: '1767517', name: 'Smash & Chill #30 (3 poules puis double élimination, 20 joueurs)' },
  { id: '1766075', name: 'Power Grid 10 (double élimination, 27 joueurs)' },
];

// Pick'em de la démo et leurs points. Seules les questions résolubles avec les données du
// tournoi sont créées ; elles se ferment au début du tournoi.
const DEMO_PICKEMS: Record<string, number> = {
  winner: 10,
  'top_n-8': 20,
  biggest_upset: 15,
  'most_picked-character': 10,
  'count-deciding_matches': 10,
  'count-forfeits': 5,
  final_sweep: 5,
  'low_seed_top4-8': 5,
};

for (const event of DEMO_EVENTS) {
  console.log(`Import de ${event.name}…`);
  const tournamentId = await importTournament('startgg', event.id);
  console.log(`  → tournaments/${tournamentId}`);

  const tournament = await loadTournament(tournamentId);
  const closesAt = toDate(tournament.data.startAt) ?? new Date();
  const questions = availableQuestions(await loadPickemData(tournamentId)).filter(
    (q) => q.id in DEMO_PICKEMS,
  );
  for (const q of questions) {
    const ref = questionsRef(tournamentId).doc(q.id);
    if ((await ref.get()).exists) continue;
    await ref.set(newQuestion(q, { points: DEMO_PICKEMS[q.id]!, closesAt, createdBy: 'demo' }));
  }
  await resolvePickems(tournamentId);
  console.log(`  → ${questions.length} Pick'em résolus`);
}
process.exit(0);
