// Journal d'audit : libellés des actions et résumé lisible de leurs détails.
import type { Timestamp } from 'firebase/firestore';
import { ROLE_LABELS } from './types.ts';

export interface AuditEntry {
  id: string;
  action: string;
  /** Auteur ; null : action automatique (synchronisation, correction en cascade…). */
  userId: string | null;
  tournamentId: string | null;
  details: Record<string, unknown>;
  at: Timestamp;
}

export const ACTION_LABELS: Record<string, string> = {
  score_correction: 'Score corrigé',
  result_invalidated: 'Résultat annulé',
  dispute_decision: 'Litige tranché',
  forfeit: 'Forfait',
  disqualification: 'Disqualification',
  participant_removed: 'Participant retiré',
  file_import: 'Import de fichier',
  file_import_undo: 'Import de fichier annulé',
  role_change: 'Rôle changé',
  account_renamed: 'Pseudo remplacé',
  account_suspended: 'Compte suspendu',
  account_restored: 'Compte rétabli',
  pickem_created: "Question Pick'em créée",
  pickem_resolved: "Question Pick'em corrigée",
  pickem_cancelled: "Question Pick'em annulée",
};

/** « avant » ou « après » : un score (2 – 0), une valeur simple ou une liste. */
function valueText(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'rien';
  if (Array.isArray(value)) return value.map(valueText).join(', ');
  if (typeof value === 'object') {
    const { scores } = value as { scores?: (number | null)[] };
    return scores ? scores.map((s) => s ?? '–').join(' – ') : JSON.stringify(value);
  }
  return String(value);
}

const REASONS: Record<string, string> = {
  forfeit: 'forfait',
  late: 'retard',
  disqualification: 'disqualification',
};

/** Détails d'une entrée, en phrases courtes (une par ligne). */
export function auditLines({ details }: Pick<AuditEntry, 'details'>): string[] {
  const text = (key: string) =>
    details[key] === undefined || details[key] === null ? '' : String(details[key]);
  const lines = [
    text('title') && `« ${text('title')} »`,
    text('roundName'),
    text('matchId') && `Match ${text('matchId')}`,
    text('questionId') && !text('title') && `Question ${text('questionId')}`,
    text('uid') && `Compte ${text('uid')}`,
    text('participantId') && `Participant ${text('participantId')}`,
    text('role') && `Nouveau rôle : ${ROLE_LABELS[text('role')] ?? text('role')}`,
    'after' in details && `${valueText(details.before)} → ${valueText(details.after)}`,
    'participantsAdded' in details &&
      `${text('participantsAdded')} ajoutés, ${text('participantsUpdated')} modifiés, ${text('results')} résultats`,
    text('reason') && `Raison : ${REASONS[text('reason')] ?? text('reason')}`,
    text('decision') && `Décision : ${text('decision')}`,
  ];
  return lines.filter((line): line is string => !!line);
}
