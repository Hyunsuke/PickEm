// Supprime les données générées par le simulateur : tournois « [Simulation] », « [Test de
// charge] », « [Audit] » et tournois de démo inachevés, avec leurs pronostics et réponses.
// Usage : npm run simulate:clean [-- --demo] [-- --accounts]
//   --demo     : supprime aussi les tournois de démo terminés (avant un nouveau simulate:demo)
//   --accounts : supprime aussi les comptes simulés (sim-*), recréés à la prochaine simulation
import 'dotenv/config';
import { parseArgs } from 'node:util';
import { cleanSimulation } from '../simulator/clean.js';

const { values } = parseArgs({
  options: {
    demo: { type: 'boolean', default: false },
    accounts: { type: 'boolean', default: false },
  },
});
const { removed, accounts } = await cleanSimulation(values);
for (const name of removed) console.log(`✔ Supprimé : ${name}`);
console.log(
  `${removed.length} tournoi(s) supprimé(s)${values.accounts ? `, ${accounts} compte(s) simulé(s)` : ''}.`,
);
process.exit(0);
