// Démo locale sans aucun identifiant : `npm run demo` à la racine (après `npm run setup`).
//
// Lance les émulateurs Firebase (Authentication et Firestore), l'API et le site, crée un compte
// administrateur, puis joue des tournois avec le simulateur : les 4 tournois terminés de la démo
// et un tournoi en direct. Tout reste sur cette machine : le projet « demo-nostra » n'existe pas
// chez Firebase (préfixe réservé « demo- »), donc aucun quota n'est consommé.
// Les données sont effacées à l'arrêt (Ctrl+C).
//
// Options : --check   s'arrête après les 4 tournois terminés (CI : test du nouvel arrivant)
//           --audit   joue les parcours dans Chrome et lance l'audit d'accessibilité, puis s'arrête

import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';

const check = process.argv.includes('--check');
const audit = process.argv.includes('--audit');

const PROJECT = 'demo-nostra';
const FIREBASE_TOOLS = 'firebase-tools@16.0.1';
const API = 'http://localhost:3000';
const WEB = 'http://localhost:5173';
const FIRESTORE = '127.0.0.1:8080';
const AUTH = '127.0.0.1:9099';
const ADMIN = { email: 'admin@demo.invalid', password: 'nostra-demo' };

// Ces valeurs passent avant celles des fichiers .env : un vrai projet configuré n'est pas touché.
const env = {
  ...process.env,
  PORT: '3000',
  SIMULATOR_API_URL: API,
  FIREBASE_PROJECT_ID: PROJECT,
  FIREBASE_WEB_API_KEY: 'demo',
  FIRESTORE_EMULATOR_HOST: FIRESTORE,
  FIREBASE_AUTH_EMULATOR_HOST: AUTH,
  METADATA_SERVER_DETECTION: 'none', // évite un avertissement du SDK Google hors du cloud
  PUBLIC_FIREBASE_EMULATOR: 'true',
  PUBLIC_FIREBASE_PROJECT_ID: PROJECT,
  PUBLIC_FIREBASE_API_KEY: 'demo',
  PUBLIC_API_URL: API,
};

const windows = process.platform === 'win32';
const running = [];

function stop(code) {
  for (const child of running) {
    if (child.exitCode !== null) continue;
    try {
      if (windows) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
      else process.kill(-child.pid, 'SIGTERM');
    } catch {
      // déjà arrêté
    }
  }
  process.exit(code);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

function fail(message) {
  console.error(`\n✗ ${message}`);
  stop(1);
}

const start = (command, cwd, extra) =>
  spawn(command, { cwd, shell: true, detached: !windows, env: { ...env, ...extra } });

/** Lance un programme qui reste ouvert ; son journal n'est affiché que s'il s'arrête. */
function serve(name, command, cwd = '.') {
  const child = start(command, cwd);
  let log = '';
  const keep = (data) => (log = (log + data).slice(-4000));
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  child.on('exit', () => fail(`${name} s'est arrêté :\n${log}`));
  running.push(child);
}

/** Lance une commande et affiche ce qu'elle écrit ; renvoie son code de fin. */
function run(command, cwd, extra = {}) {
  const child = start(command, cwd, extra);
  running.push(child);
  child.stdout.pipe(process.stdout);
  child.stderr.pipe(process.stderr);
  return new Promise((resolve) => child.on('exit', (code) => resolve(code ?? 1)));
}

async function must(command, cwd) {
  if ((await run(command, cwd)) !== 0) fail(`Échec de : ${command}`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(name, test, seconds) {
  for (let i = 0; i < seconds; i++) {
    if (await test().catch(() => false)) return console.log(`✔ ${name}`);
    await sleep(1000);
  }
  fail(`${name} : pas de réponse après ${seconds} s`);
}
const answers = (url) => () => fetch(url).then((res) => res.ok);

/** Tournois de l'émulateur : [{ id, name, status }]. */
async function tournaments() {
  const res = await fetch(
    `http://${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/tournaments`,
    { headers: { Authorization: 'Bearer owner' } }, // jeton admin de l'émulateur
  );
  const { documents = [] } = await res.json();
  return documents.map((doc) => ({
    id: doc.name.split('/').at(-1),
    name: doc.fields.name.stringValue,
    status: doc.fields.status.stringValue,
  }));
}

// ---------- Vérifications ----------
if (!existsSync('backend/node_modules') || !existsSync('frontend/node_modules')) {
  fail("Dépendances absentes. Lancez d'abord : npm run setup");
}
const java = spawnSync('java', ['-version'], { encoding: 'utf8' });
const javaVersion = Number(java.stderr?.match(/version "(\d+)/)?.[1] ?? 0);
if (javaVersion < 25) {
  fail(
    `Java 25 ou plus est nécessaire à l'émulateur Firestore (${javaVersion ? `version ${javaVersion} trouvée` : 'introuvable'}).\n  Installez-le depuis https://adoptium.net, puis relancez : npm run demo`,
  );
}
for (const port of [3000, 5173, 8080, 9099]) {
  const free = await new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen(port, () => server.close(() => resolve(true)));
  });
  if (!free) fail(`Le port ${port} est déjà utilisé : arrêtez le programme qui l'occupe`);
}

// ---------- Services ----------
console.log('Démarrage (la première fois, environ 400 Mo sont téléchargés)…');
serve(
  'Émulateur Firebase',
  `npx --yes ${FIREBASE_TOOLS} emulators:start --project ${PROJECT} --only auth,firestore`,
);
await waitFor('Émulateur Authentication', answers(`http://${AUTH}`), 600);
await waitFor('Émulateur Firestore', answers(`http://${FIRESTORE}`), 600);
serve('API', 'npx tsx src/index.ts', 'backend');
serve('Site', 'npx vite dev --port 5173 --strictPort', 'frontend');
await waitFor(`API sur ${API}`, answers(`${API}/health`), 60);
await waitFor(`Site sur ${WEB}`, answers(WEB), 60);

// ---------- Données ----------
await must(`npm run --silent create-admin -- ${ADMIN.email} ${ADMIN.password}`, 'backend');
await must('npm run --silent simulate:demo', 'backend');
const finished = (await tournaments()).filter((t) => t.status === 'finished');
if (finished.length !== 4) fail(`4 tournois terminés attendus, ${finished.length} trouvés`);

if (check) {
  console.log('\n✔ La plateforme démarre et les 4 tournois simulés sont terminés.');
  stop(0);
}

const live = (options) =>
  run(`npm run --silent simulate -- --speed live --players 8 ${options}`, 'backend');

if (audit) {
  // Un tournoi en direct avec ses pronostics ouverts, un tournoi à venir avec ses Pick'em ouverts.
  live('--format double_elimination --mode both --start-in 1 --window 3600');
  live('--format round_robin --start-in 120');
  let open;
  await waitFor(
    'Tournois en cours et à venir',
    async () => {
      open = (await tournaments()).filter((t) => t.status !== 'finished');
      return open.length === 2 && open.some((t) => t.status === 'ongoing');
    },
    180,
  );
  await sleep(10_000); // les spectateurs simulés finissent de répondre
  open.sort((a) => (a.status === 'ongoing' ? -1 : 1));
  stop(
    await run('npm run --silent audit:a11y', 'frontend', {
      AUDIT_URL: WEB,
      AUDIT_TOURNAMENTS: [...open, ...finished].map((t) => t.id).join(','),
      AUDIT_EMAIL: ADMIN.email,
      AUDIT_PASSWORD: ADMIN.password,
      // Parcours joués dans le navigateur (arbre complet, groupe d'amis).
      AUDIT_API: API,
      AUDIT_AUTH_EMULATOR: AUTH,
    }),
  );
}

console.log(`
✔ La démo est prête : ${WEB}
  Administrateur : ${ADMIN.email} / ${ADMIN.password}
  Un tournoi en direct commence dans 2 minutes : créez un compte sur ${WEB}/inscription
  et répondez à ses Pick'em, puis pronostiquez ses matchs.
  Ctrl+C pour tout arrêter (les données de la démo sont effacées).
`);
await live('--format double_elimination --mode both --start-in 2');
