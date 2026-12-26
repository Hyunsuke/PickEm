// Chaîne de traitement d'un résultat (voir docs/technique/architecture.md).
//
// À appeler après TOUTE écriture de résultat : saisie de l'admin, double confirmation des
// joueurs, litige tranché, forfait, import de fichier, synchronisation start.gg, simulateur.
// Chaque étape de la chaîne est ajoutée ici, et seulement ici.

import { oneAtATime } from '../oneAtATime.js';
import { resolvePickems } from '../pickems/store.js';
import { resolvePredictions } from '../predictions/store.js';
import { refreshTournament } from '../tournaments/store.js';

/**
 * Une seule chaîne à la fois par tournoi : si deux résultats arrivent en même temps, la
 * seconde attend la fin de la première et repart de l'état à jour. Sans cela, un calcul
 * parti de l'état d'avant pourrait écrire ses points et son classement après le plus récent.
 * (Clé différente de celle de refreshTournament, qui a sa propre file : pas d'interblocage.)
 */
export function onResultsChanged(tournamentId: string, actorId: string | null = null) {
  return oneAtATime(`results:${tournamentId}`, () => runChain(tournamentId, actorId));
}

async function runChain(tournamentId: string, actorId: string | null) {
  // 1. L'arbre avance et les qualifiés sont recalculés (tournois internes ; pour un import,
  //    l'arbre vient de la source et refreshTournament ne fait rien).
  await refreshTournament(tournamentId, actorId);
  // 2. Pick'em résolus (et recalculés si un score a été corrigé).
  await resolvePickems(tournamentId);
  // 3. Points des pronostics (historique des corrections), puis classements du tournoi et
  //    général, qui additionnent pronostics et Pick'em.
  await resolvePredictions(tournamentId);
}
