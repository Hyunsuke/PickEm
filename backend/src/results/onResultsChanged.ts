// Chaîne de traitement d'un résultat (voir docs/technique/architecture.md).
//
// À appeler après TOUTE écriture de résultat : saisie de l'admin, double confirmation des
// joueurs, litige tranché, forfait, import de fichier, synchronisation start.gg, simulateur.
// Chaque étape de la chaîne est ajoutée ici, et seulement ici.

import { resolvePickems } from '../pickems/store.js';
import { refreshTournament } from '../tournaments/store.js';

export async function onResultsChanged(tournamentId: string, actorId: string | null = null) {
  // 1. L'arbre avance et les qualifiés sont recalculés (tournois internes ; pour un import,
  //    l'arbre vient de la source et refreshTournament ne fait rien).
  await refreshTournament(tournamentId, actorId);
  // 2. Pick'em résolus (et recalculés si un score a été corrigé).
  await resolvePickems(tournamentId);
  //    Pronostics — à brancher par la personne 3.
  // 3. Classements mis à jour — à brancher par la personne 3.
}
