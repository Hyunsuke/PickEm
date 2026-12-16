// Import et synchronisation des tournois externes (start.gg…) dans Firestore.
//
// Mode dégradé : si la source ne répond pas, on ne touche pas aux données déjà en base
// (elles restent affichées), on note l'erreur dans `syncError`, et la synchro suivante
// réessaie toute seule.

import type { DocumentReference } from 'firebase-admin/firestore';
import { getConnector } from '../connectors/index.js';
import type { ImportedTournament } from '../connectors/types.js';
import { HttpError } from '../errors.js';
import { db } from '../firebase.js';
import { onResultsChanged } from '../results/onResultsChanged.js';

const SYNC_INTERVAL_MS = 2 * 60_000;

// Dernière version écrite de chaque document. Firestore facture chaque écriture :
// on ne réécrit que ce qui a changé depuis la dernière synchro.
// Vidé au redémarrage du serveur : la première synchro réécrit alors tout.
const lastWritten = new Map<string, string>();

function connectorFor(source: string) {
  const connector = getConnector(source);
  if (!connector) throw new HttpError(400, `Source inconnue : ${source}`);
  return connector;
}

async function save(tournamentId: string, source: string, data: ImportedTournament) {
  const ref = db.collection('tournaments').doc(tournamentId);
  const { phases, participants, matches, ...tournament } = data;

  const writer = db.bulkWriter();
  const writes: Promise<unknown>[] = [];
  const write = (doc: DocumentReference, value: object) => {
    const json = JSON.stringify(value);
    if (lastWritten.get(doc.path) === json) return;
    writes.push(writer.set(doc, value).then(() => lastWritten.set(doc.path, json)));
  };

  for (const { id, ...phase } of phases) write(ref.collection('phases').doc(id), phase);
  for (const { id, ...participant } of participants) {
    write(ref.collection('participants').doc(id), participant);
  }
  for (const { id, ...match } of matches) write(ref.collection('matches').doc(id), match);

  await writer.close();
  await Promise.all(writes);

  // Le document du tournoi en dernier : lastSyncedAt n'est mis à jour que si tout est écrit.
  // merge : on garde les champs ajoutés par la plateforme (réglages des pronostics…).
  await ref.set(
    {
      ...tournament,
      source,
      readOnly: true,
      // Données publiques de la source : toujours listées sur la plateforme.
      visibility: 'public',
      lastSyncedAt: new Date(),
      syncError: null,
    },
    { merge: true },
  );
}

/**
 * Importe un tournoi externe. Le réimporter ne crée pas de doublon : il réécrit
 * tous ses documents (utile aussi pour réparer des données supprimées à la main).
 */
export async function importTournament(source: string, externalId: string) {
  const data = await connectorFor(source).fetchTournament(externalId);
  const tournamentId = `${source}-${externalId}`;
  for (const path of lastWritten.keys()) {
    if (path.startsWith(`tournaments/${tournamentId}/`)) lastWritten.delete(path);
  }
  await save(tournamentId, source, data);
  return tournamentId;
}

/** Met à jour un tournoi déjà importé depuis sa source. */
export async function syncTournament(tournamentId: string) {
  const ref = db.collection('tournaments').doc(tournamentId);
  const snapshot = await ref.get();
  const { source, externalId, readOnly } = snapshot.data() ?? {};
  if (!snapshot.exists || !readOnly) {
    throw new HttpError(404, `Tournoi importé ${tournamentId} introuvable`);
  }

  try {
    const data = await connectorFor(source).fetchTournament(externalId);
    await save(tournamentId, source, data);
  } catch (error) {
    await ref.update({ syncError: (error as Error).message });
    throw error;
  }
  // Même chaîne qu'une saisie : pronostics, Pick'em et classements suivent la source.
  await onResultsChanged(tournamentId);
}

/** Synchronise tous les tournois importés qui ne sont pas terminés. */
export async function syncAllOngoing() {
  const snapshot = await db.collection('tournaments').where('readOnly', '==', true).get();
  const toSync = snapshot.docs.filter((doc) => doc.data().status !== 'finished');

  for (const doc of toSync) {
    try {
      await syncTournament(doc.id);
    } catch (error) {
      console.error(`Synchro de ${doc.id} échouée : ${(error as Error).message}`);
    }
  }
}

/** Lance la synchro toutes les 2 minutes (appelé au démarrage du serveur). */
export function startPeriodicSync() {
  let running = false;

  setInterval(async () => {
    // Une synchro de gros tournoi peut durer plus longtemps que l'intervalle.
    if (running) return;
    running = true;
    try {
      await syncAllOngoing();
    } catch (error) {
      console.error(`Synchro impossible : ${(error as Error).message}`);
    } finally {
      running = false;
    }
  }, SYNC_INTERVAL_MS);
}
