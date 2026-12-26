// Migrations des données, sans effet si elles sont déjà faites. Lancé par la CI à chaque
// déploiement, après les règles Firestore. Usage : npm run migrate
import 'dotenv/config';
import { db } from '../firebase.js';

// Les tournois créés avant le champ `visibility` (imports surtout) ne sont plus listés par
// les règles Firestore : ils deviennent publics, comme avant. Un import terminé n'est plus
// resynchronisé, il ne recevrait jamais ce champ autrement.
const tournaments = await db.collection('tournaments').get();
const missing = tournaments.docs.filter((doc) => doc.data().visibility === undefined);
for (const doc of missing) await doc.ref.set({ visibility: 'public' }, { merge: true });
console.log(`Migration : ${missing.length} tournoi(s) sans visibilité passé(s) en public.`);
process.exit(0);
