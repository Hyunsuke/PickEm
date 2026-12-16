// Notifications aux utilisateurs (match appelé, changement d'horaire, litige…).
// Stockées dans `notifications/{id}` : chaque utilisateur lit les siennes en temps réel
// (web et mobile). L'application mobile peut s'en servir pour ses notifications push.

import { db } from './firebase.js';

export type NotificationType =
  | 'match_called'
  | 'schedule_changed'
  | 'result_confirmed'
  | 'dispute_opened'
  | 'dispute_resolved'
  | 'registration_update'
  | 'pickem_cancelled';

export async function notify(
  userIds: (string | null | undefined)[],
  notification: { type: NotificationType; message: string; tournamentId: string; matchId?: string },
) {
  const unique = [...new Set(userIds.filter((id): id is string => !!id))];
  if (unique.length === 0) return;
  const batch = db.batch();
  for (const userId of unique) {
    batch.set(db.collection('notifications').doc(), {
      ...notification,
      matchId: notification.matchId ?? null,
      userId,
      read: false,
      at: new Date(),
    });
  }
  await batch.commit();
}
