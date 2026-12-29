// Variables d'environnement du web (valeurs dans frontend/.env, voir .env.example).
// `public: true` : lisibles par le navigateur, ce ne sont pas des secrets.
// `static: true` : valeur fixée au moment du build.
import { defineEnvVars } from '@sveltejs/kit/env';

const firebase = { public: true, static: true, description: 'Configuration web Firebase' };

export const variables = defineEnvVars({
  PUBLIC_FIREBASE_API_KEY: firebase,
  PUBLIC_FIREBASE_AUTH_DOMAIN: firebase,
  PUBLIC_FIREBASE_PROJECT_ID: firebase,
  PUBLIC_FIREBASE_STORAGE_BUCKET: firebase,
  PUBLIC_FIREBASE_MESSAGING_SENDER_ID: firebase,
  PUBLIC_FIREBASE_APP_ID: firebase,
  PUBLIC_FIREBASE_EMULATOR: {
    ...firebase,
    description: '« true » : émulateur Firebase local (npm run demo). Absent en temps normal.',
    schema: (value: string | undefined) => value === 'true',
  },
  PUBLIC_API_URL: { public: true, static: true, description: 'URL de l’API Express' },
});
