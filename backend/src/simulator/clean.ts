// Suppression des données générées par le simulateur (tournois de test, comptes simulés).

import { auth, db } from '../firebase.js';
import { refreshGeneral } from '../predictions/store.js';
import { chunkedBatch, tournamentRef } from '../tournaments/store.js';

/** Collections rattachées à un tournoi par leur champ tournamentId (hors journal d'audit). */
const LINKED = [
  'pickemAnswers',
  'predictions',
  'pointsHistory',
  'disputeEvidence',
  'teamInvites',
  'notifications',
  'fileImports',
];
const SUBCOLLECTIONS = ['phases', 'participants', 'matches', 'pickems', 'crowd', 'live'];

/** Supprime un tournoi et toutes ses données. Le journal d'audit est gardé (historique). */
export async function deleteTournamentData(id: string) {
  const batch = chunkedBatch();
  for (const name of SUBCOLLECTIONS) {
    for (const doc of (await tournamentRef(id).collection(name).get()).docs) batch.delete(doc.ref);
  }
  for (const name of LINKED) {
    const docs = await db.collection(name).where('tournamentId', '==', id).get();
    for (const doc of docs.docs) batch.delete(doc.ref);
  }
  batch.delete(db.collection('tournamentSecrets').doc(id));
  batch.delete(tournamentRef(id));
  await batch.commit();
}

/** Préfixes des noms de tournois créés par le simulateur. */
export const TEST_PREFIXES = ['[Simulation]', '[Test de charge]', '[Audit]'];
export const DEMO_PREFIX = '[Démo]';

/**
 * Supprime les tournois de test (et ceux de démo inachevés, restes d'une simulation
 * interrompue). `demo` : supprime aussi les tournois de démo terminés. `accounts` : supprime
 * les comptes simulés (recréés automatiquement à la prochaine simulation).
 */
export async function cleanSimulation(options: { demo?: boolean; accounts?: boolean } = {}) {
  const tournaments = await db.collection('tournaments').where('source', '==', 'internal').get();
  const removed: string[] = [];
  for (const doc of tournaments.docs) {
    const { name, status } = doc.data() as { name: string; status: string };
    const isTest = TEST_PREFIXES.some((prefix) => name.startsWith(prefix));
    const isDemo = name.startsWith(DEMO_PREFIX);
    if (isTest || (isDemo && (options.demo || status !== 'finished'))) {
      await deleteTournamentData(doc.id);
      removed.push(name);
    }
  }

  let accounts = 0;
  if (options.accounts) {
    let pageToken: string | undefined;
    const uids: string[] = [];
    do {
      const page = await auth.listUsers(1000, pageToken);
      uids.push(...page.users.map((u) => u.uid).filter((uid) => uid.startsWith('sim-')));
      pageToken = page.pageToken;
    } while (pageToken);
    for (let i = 0; i < uids.length; i += 1000) await auth.deleteUsers(uids.slice(i, i + 1000));
    const batch = chunkedBatch();
    for (const uid of uids) batch.delete(db.collection('users').doc(uid));
    await batch.commit();
    accounts = uids.length;
  }

  // Le classement général ne doit plus compter les tournois supprimés.
  if (removed.length > 0) await refreshGeneral();
  return { removed, accounts };
}
