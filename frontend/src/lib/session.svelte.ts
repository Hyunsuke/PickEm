// Utilisateur connecté, réactif : utilisable dans n'importe quel composant.
// `ready` passe à true quand Firebase sait si quelqu'un est connecté.
// `role` vient du custom claim Firebase (posé par l'API) : 'admin', 'player', 'spectator'
// ou null si l'inscription n'est pas terminée (profil pas encore créé).
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from './firebase';

export type Role = 'admin' | 'player' | 'spectator';

export const session = $state<{ user: User | null; ready: boolean; role: Role | null }>({
  user: null,
  ready: false,
  role: null,
});

/** Relit le rôle (à appeler après un changement de profil : le jeton est rafraîchi). */
export async function refreshRole() {
  const user = auth.currentUser;
  if (!user) {
    session.role = null;
    return;
  }
  const token = await user.getIdTokenResult(true);
  session.role = (token.claims.role as Role | undefined) ?? null;
}

onAuthStateChanged(auth, async (user) => {
  session.user = user;
  session.role = user ? (((await user.getIdTokenResult()).claims.role as Role) ?? null) : null;
  session.ready = true;
});
