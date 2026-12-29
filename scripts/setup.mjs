// Installation complète pour un nouveau développeur : `npm run setup` à la racine.
// 1. installe les dépendances (racine, backend, frontend) ;
// 2. crée les fichiers .env à partir des .env.example ;
// 3. importe les données de démo si les identifiants du backend sont renseignés.
// La commande peut être relancée sans risque : rien n'est écrasé.

import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';

const run = (command, cwd = '.') => {
  console.log(`\n▶ ${command}${cwd === '.' ? '' : ` (dans ${cwd}/)`}`);
  execSync(command, { cwd, stdio: 'inherit' });
};

/** Variables d'un fichier .env : { NOM: valeur }. */
const readEnv = (path) =>
  Object.fromEntries(
    readFileSync(path, 'utf8')
      .split('\n')
      .map((line) => line.match(/^([A-Z_]+)=(.*)$/))
      .filter(Boolean)
      .map(([, name, value]) => [name, value.trim().replace(/^"|"$/g, '')]),
  );

run('npm install');
run('npm ci', 'backend');
run('npm ci', 'frontend');

for (const dir of ['backend', 'frontend']) {
  if (!existsSync(`${dir}/.env`)) {
    copyFileSync(`${dir}/.env.example`, `${dir}/.env`);
    console.log(`\n✔ ${dir}/.env créé à partir de ${dir}/.env.example`);
  }
}

// Une variable est manquante si elle est vide ou encore identique à l'exemple.
const example = readEnv('backend/.env.example');
const env = readEnv('backend/.env');
const required = [
  'FIREBASE_PROJECT_ID',
  'FIREBASE_CLIENT_EMAIL',
  'FIREBASE_PRIVATE_KEY',
  'STARTGG_API_TOKEN',
];
const missing = required.filter((name) => !env[name] || env[name] === example[name]);

if (missing.length > 0) {
  console.log(`
✔ Installation faite. Pour lancer la plateforme avec des tournois simulés, sans identifiants :
    npm run demo                  → http://localhost:5173 (Java 25 ou plus nécessaire)

  Pour travailler sur le projet Firebase de l'équipe, il manque dans backend/.env :
  ${missing.join(', ')}
  → Demandez-les à un membre de l'équipe (jamais dans le dépôt), complétez backend/.env,
    puis relancez : npm run setup`);
  process.exit(0);
}

run('npm run import-demo', 'backend');

console.log(`
✔ Tout est prêt. Pour lancer la plateforme, dans deux terminaux :
    cd backend && npm run dev     → API sur http://localhost:3000
    cd frontend && npm run dev    → site sur http://localhost:5173
  Compte administrateur : cd backend && npm run create-admin -- <email> <mot de passe>`);
