import { db } from '../firebase.js';

/**
 * Nom public d'un compte : son pseudo. Jamais son e-mail (donnée personnelle) : sans pseudo,
 * « Joueur » suivi du début de son id.
 */
export async function publicName(uid: string): Promise<string> {
  const profile = await db.collection('users').doc(uid).get();
  return String(profile.data()?.displayName ?? `Joueur ${uid.slice(0, 6)}`);
}
