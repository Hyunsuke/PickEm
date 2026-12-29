// Journal d'audit des actions sensibles (correction de score, décision de litige,
// disqualification, import de fichier…). Lisible par les admins uniquement.

import { db } from './firebase.js';

export type AuditAction =
  | 'score_correction'
  | 'result_invalidated'
  | 'dispute_decision'
  | 'forfeit'
  | 'disqualification'
  | 'file_import'
  | 'file_import_undo'
  | 'role_change'
  | 'account_renamed'
  | 'account_suspended'
  | 'account_restored'
  | 'participant_removed'
  | 'pickem_created'
  | 'pickem_resolved'
  | 'pickem_cancelled';

export async function audit(
  action: AuditAction,
  userId: string | null,
  tournamentId: string | null,
  details: Record<string, unknown>,
) {
  await db.collection('auditLog').add({ action, userId, tournamentId, details, at: new Date() });
}
