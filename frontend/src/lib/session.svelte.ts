// Utilisateur connecté, réactif : utilisable dans n'importe quel composant.
// `ready` passe à true quand Firebase sait si quelqu'un est connecté.
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from './firebase';

export const session = $state<{ user: User | null; ready: boolean }>({
  user: null,
  ready: false,
});

onAuthStateChanged(auth, (user) => {
  session.user = user;
  session.ready = true;
});
