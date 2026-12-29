// Migrations des données, sans effet si elles sont déjà faites. Lancé par la CI à chaque
// déploiement, après les règles Firestore. Usage : npm run migrate
import 'dotenv/config';
import { db } from '../firebase.js';
import { refreshGeneral, resolvePredictions } from '../predictions/store.js';

// Les tournois créés avant le champ `visibility` (imports surtout) ne sont plus listés par
// les règles Firestore : ils deviennent publics, comme avant. Un import terminé n'est plus
// resynchronisé, il ne recevrait jamais ce champ autrement.
const tournaments = await db.collection('tournaments').get();
const missing = tournaments.docs.filter((doc) => doc.data().visibility === undefined);
for (const doc of missing) await doc.ref.set({ visibility: 'public' }, { merge: true });
console.log(`Migration : ${missing.length} tournoi(s) sans visibilité passé(s) en public.`);

// Badges et saisons : les tournois terminés avant leur arrivée sont complétés une seule fois
// (le classement d'un tournoi déjà traité contient `badges`).
let completed = 0;
for (const doc of tournaments.docs) {
  if (doc.data().status !== 'finished' || doc.data().isTemplate) continue;
  const standings = (await doc.ref.collection('live').doc('standings').get()).data();
  if (!standings || standings.badges) continue;
  await resolvePredictions(doc.id);
  completed++;
}
if (completed > 0) await refreshGeneral();
console.log(`Migration : badges et saisons calculés pour ${completed} tournoi(s) terminé(s).`);
process.exit(0);
