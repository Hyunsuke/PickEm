// Crée un compte administrateur, ou donne le rôle admin à un compte existant.
// Usage : npm run create-admin -- <email> <mot de passe>
// (si le compte existe déjà, son mot de passe n'est pas modifié)
import 'dotenv/config';
import { auth } from '../firebase.js';

const [email, password] = process.argv.slice(2);
if (!email || !password) {
  console.error('Usage : npm run create-admin -- <email> <mot de passe>');
  process.exit(1);
}

const user = await auth.getUserByEmail(email).catch(() => auth.createUser({ email, password }));
await auth.setCustomUserClaims(user.uid, { role: 'admin' });
console.log(`${email} est administrateur. Reconnectez-vous pour que le rôle soit pris en compte.`);
