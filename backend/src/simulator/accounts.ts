// Simulateur : comptes générés et appels à l'API en leur nom.
//
// Les comptes sont fictifs (uid « sim-… », e-mail en @simulation.invalid, pseudo inventé) et
// réutilisés d'une simulation à l'autre. Pour appeler l'API comme un vrai client, le
// simulateur obtient un jeton Firebase de chaque compte (jeton personnalisé échangé auprès
// de Firebase Authentication).

import { readFileSync } from 'node:fs';
import { auth } from '../firebase.js';
import { mapLimit } from './mapLimit.js';
import { fakeName } from './play.js';

export type SimRole = 'admin' | 'player' | 'spectator';

export interface SimAccount {
  uid: string;
  name: string;
  token: string;
}

/** Clé web publique Firebase (pas un secret) : FIREBASE_WEB_API_KEY, sinon celle du web. */
function webApiKey() {
  if (process.env.FIREBASE_WEB_API_KEY) return process.env.FIREBASE_WEB_API_KEY;
  try {
    const env = readFileSync(new URL('../../../frontend/.env', import.meta.url), 'utf8');
    const key = env.match(/^PUBLIC_FIREBASE_API_KEY="?([^"\n]+)/m)?.[1];
    if (key) return key;
  } catch {
    // pas de frontend/.env : message ci-dessous
  }
  throw new Error('FIREBASE_WEB_API_KEY manquant dans backend/.env (voir .env.example)');
}

/**
 * Crée les comptes qui n'existent pas encore (par lots de 100, la limite de getUsers), avec leur rôle.
 * Les spectateurs n'ont pas besoin de rôle : un compte sans rôle est spectateur.
 */
export async function ensureAccounts(accounts: { uid: string; name: string; role: SimRole }[]) {
  for (let i = 0; i < accounts.length; i += 100) {
    const chunk = accounts.slice(i, i + 100);
    const { notFound } = await auth.getUsers(chunk.map(({ uid }) => ({ uid })));
    const missing = new Set(notFound.map((id) => ('uid' in id ? id.uid : '')));
    const toCreate = chunk.filter((a) => missing.has(a.uid));
    if (toCreate.length === 0) continue;
    const result = await auth.importUsers(
      toCreate.map((a) => ({
        uid: a.uid,
        email: `${a.uid}@simulation.invalid`,
        displayName: a.name,
        ...(a.role === 'spectator' ? {} : { customClaims: { role: a.role } }),
      })),
    );
    if (result.failureCount > 0) {
      throw new Error(`Création de comptes impossible : ${result.errors[0]?.error.message}`);
    }
  }
}

/** Adresse de Firebase Authentication : l'émulateur local s'il est utilisé, sinon le vrai service. */
export function identityUrl(emulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  const service = 'identitytoolkit.googleapis.com/v1';
  return emulatorHost ? `http://${emulatorHost}/${service}` : `https://${service}`;
}

/** Jeton Firebase du compte (valable une heure), comme après une connexion. */
export async function signIn(uid: string): Promise<string> {
  const customToken = await auth.createCustomToken(uid);
  const res = await fetch(`${identityUrl()}/accounts:signInWithCustomToken?key=${webApiKey()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: customToken, returnSecureToken: true }),
  });
  const body = (await res.json()) as { idToken?: string; error?: { message: string } };
  if (!body.idToken) throw new Error(`Connexion de ${uid} impossible : ${body.error?.message}`);
  return body.idToken;
}

/** Crée (si besoin) et connecte des comptes ; renvoie leurs jetons. */
export async function accounts(role: SimRole, count: number, offset = 0): Promise<SimAccount[]> {
  const list = Array.from({ length: count }, (_, i) => {
    const n = String(offset + i + 1).padStart(4, '0');
    // Les joueurs apparaissent dans les tournois : pseudo inventé. Les autres restent internes.
    // Joueurs et spectateurs apparaissent sur la plateforme : pseudo inventé (les spectateurs
    // dans les classements des pronostiqueurs). L'admin reste interne.
    const name =
      role === 'player'
        ? fakeName(offset + i)
        : role === 'spectator'
          ? fakeName(5000 + offset + i)
          : `${role}-${n}`;
    return { uid: `sim-${role}-${n}`, name, role };
  });
  await ensureAccounts(list);
  return mapLimit(list, 20, async ({ uid, name }) => ({ uid, name, token: await signIn(uid) }));
}

// ---------- Appels à l'API ----------

export const API_URL =
  process.env.SIMULATOR_API_URL ?? `http://localhost:${process.env.PORT ?? 3000}`;

/** Appel à l'API au nom d'un compte. Lève une erreur claire si l'API refuse. */
export async function call<T = unknown>(
  account: Pick<SimAccount, 'uid' | 'token'>,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const send = () =>
    fetch(`${API_URL}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${account.token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  let res = await send();
  // Jeton expiré (valable une heure, une simulation en temps réel peut durer plus) :
  // on reconnecte le compte et on réessaie une fois.
  if (res.status === 401) {
    account.token = await signIn(account.uid);
    res = await send();
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} : ${data.error ?? 'erreur'}`);
  return data as T;
}

/** Vérifie que l'API tourne avant de lancer une simulation. */
export async function checkApi() {
  try {
    const res = await fetch(`${API_URL}/health`);
    if (res.ok) return;
  } catch {
    // message ci-dessous
  }
  throw new Error(`L'API ne répond pas sur ${API_URL}. Lancez-la : cd backend && npm run dev`);
}
