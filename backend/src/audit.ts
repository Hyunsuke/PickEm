// Journal d'audit des actions sensibles (correction de score, décision de litige,
// disqualification, import de fichier…). Lisible par les admins uniquement.

import { db } from './firebase.js';

export type AuditAction =
  | 'role_change'
  | 'participant_removed'
  | 'result_invalidated'
  | 'score_correction'
  | 'dispute_decision'
  | 'forfeit'
  | 'disqualification';

export async function audit(
  action: AuditAction,
  userId: string | null,
  tournamentId: string | null,
  details: Record<string, unknown>,
) {
  await db.collection('auditLog').add({ action, userId, tournamentId, details, at: new Date() });
}
