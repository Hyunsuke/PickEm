import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

const projectId = process.env.FIREBASE_PROJECT_ID;

if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  // Émulateur Firebase local (npm run demo) : ni identifiants, ni quota consommé. On exige les
  // deux émulateurs et un projet « demo- », que Firebase ne relie jamais à un vrai projet.
  if (
    !process.env.FIRESTORE_EMULATOR_HOST ||
    !process.env.FIREBASE_AUTH_EMULATOR_HOST ||
    !projectId?.startsWith('demo-')
  ) {
    throw new Error(
      'Émulateur Firebase : définissez FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST et un FIREBASE_PROJECT_ID qui commence par « demo- » (npm run demo le fait)',
    );
  }
  initializeApp({ projectId });
} else {
  initializeApp({
    credential: cert({
      projectId,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    }),
  });
}

export const db = getFirestore();
// Un champ facultatif absent (undefined) n'est simplement pas écrit, au lieu de lever une erreur.
db.settings({ ignoreUndefinedProperties: true });
export const auth = getAuth();
