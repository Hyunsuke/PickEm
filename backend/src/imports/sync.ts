// Import et synchronisation des tournois externes (start.gg…) dans Firestore.
//
// Mode dégradé : si la source ne répond pas, on ne touche pas aux données déjà en base
// (elles restent affichées), on note l'erreur dans `syncError`, et la synchro suivante
// réessaie toute seule.

import type { DocumentReference } from 'firebase-admin/firestore';
import { audit } from '../audit.js';
import { getConnector } from '../connectors/index.js';
import type { ImportedMatch, ImportedTournament } from '../connectors/types.js';
import { HttpError } from '../errors.js';
import { db } from '../firebase.js';
import { movePredictions } from '../predictions/store.js';
import { onResultsChanged } from '../results/onResultsChanged.js';

const SYNC_INTERVAL_MS = 2 * 60_000;

// Dernière version écrite de chaque document. Firestore facture chaque écriture :
// on ne réécrit que ce qui a changé depuis la dernière synchro.
// Vidé au redémarrage du serveur : la première synchro réécrit alors tout.
const lastWritten = new Map<string, string>();
// Tournois dont les documents ont déjà été comparés à la source depuis le démarrage.
const compared = new Set<string>();

function connectorFor(source: string) {
  const connector = getConnector(source);
  if (!connector) throw new HttpError(400, `Source inconnue : ${source}`);
  return connector;
}

type Previous = Pick<
  ImportedMatch,
  'phaseId' | 'group' | 'round' | 'status' | 'winnerId' | 'slots'
>;

/** Avant l'écriture : matchs tels qu'ils étaient, et documents qui n'existent plus à la source. */
async function compareWithSource(tournamentId: string, present: Set<string>) {
  const root = `tournaments/${tournamentId}`;
  const known = new Map<string, unknown>();
  for (const [path, json] of lastWritten) {
    if (path.startsWith(`${root}/`)) known.set(path, JSON.parse(json));
  }
  // Première synchro depuis le démarrage : seule fois où les documents sont relus (quota).
  if (!compared.has(tournamentId)) {
    for (const name of ['phases', 'participants', 'matches']) {
      const snapshot = await db.doc(root).collection(name).get();
      for (const doc of snapshot.docs) known.set(doc.ref.path, doc.data());
    }
    compared.add(tournamentId);
  }
  const before = new Map(
    [...known]
      .filter(([path]) => path.startsWith(`${root}/matches/`))
      .map(([path, data]) => [path.split('/').at(-1)!, data as Previous]),
  );
  return { before, stale: [...known.keys()].filter((path) => !present.has(path)) };
}

const pairOf = (match: Previous) => match.slots.map((s) => s.participantId).sort();
/** Même affiche, au même endroit de l'arbre : c'est le même match, avec un nouvel identifiant. */
const sameMatch = (a: Previous, b: Previous) =>
  a.phaseId === b.phaseId &&
  a.group === b.group &&
  a.round === b.round &&
  pairOf(a).every((id) => id !== null) &&
  JSON.stringify(pairOf(a)) === JSON.stringify(pairOf(b));

/**
 * Suit les changements de la source : un résultat corrigé est journalisé, un match renuméroté
 * garde ses pronostics, et ce qui a disparu est supprimé.
 */
async function followSource(
  tournamentId: string,
  matches: ImportedMatch[],
  before: Map<string, Previous>,
  stale: string[],
) {
  for (const match of matches) {
    const old = before.get(match.id);
    if (old?.status !== 'finished') continue;
    const result = (m: Previous) => ({ winnerId: m.winnerId, scores: m.slots.map((s) => s.score) });
    if (JSON.stringify(result(old)) === JSON.stringify(result(match))) continue;
    await audit('score_correction', null, tournamentId, {
      matchId: match.id,
      before: result(old),
      after: result(match),
      reason: 'Corrigé par la source',
    });
  }
  // Plus aucun match à la source : réponse incomplète ou arbre en préparation, on garde tout.
  if (matches.length === 0) return;
  const added = matches.filter((m) => !before.has(m.id));
  for (const path of stale) {
    const [, , collection, id] = path.split('/');
    const old = collection === 'matches' ? before.get(id!) : undefined;
    const index = old ? added.findIndex((m) => sameMatch(old, m)) : -1;
    if (index >= 0) await movePredictions(tournamentId, id!, added.splice(index, 1)[0]!.id);
    await db.doc(path).delete();
    lastWritten.delete(path);
  }
}

async function save(tournamentId: string, source: string, data: ImportedTournament) {
  const ref = db.collection('tournaments').doc(tournamentId);
  const { phases, participants, matches, ...tournament } = data;

  const writer = db.bulkWriter();
  const writes: Promise<unknown>[] = [];
  const present = new Set<string>();
  const write = (doc: DocumentReference, value: object) => {
    present.add(doc.path);
    const json = JSON.stringify(value);
    if (lastWritten.get(doc.path) === json) return;
    writes.push(writer.set(doc, value).then(() => lastWritten.set(doc.path, json)));
  };

  for (const { id, ...phase } of phases) write(ref.collection('phases').doc(id), phase);
  for (const { id, ...participant } of participants) {
    write(ref.collection('participants').doc(id), participant);
  }
  for (const { id, ...match } of matches) write(ref.collection('matches').doc(id), match);

  const { before, stale } = await compareWithSource(tournamentId, present);
  await writer.close();
  await Promise.all(writes);
  await followSource(tournamentId, matches, before, stale);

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
  compared.delete(tournamentId);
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
