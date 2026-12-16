// Appel à l'API Express. Ajoute le jeton de l'utilisateur connecté et transforme
// les réponses d'erreur ({ error: message, fields? }) en ApiError avec ce message.
import { PUBLIC_API_URL } from '$app/env/public';
import { auth } from './firebase';

/** Erreur renvoyée par l'API. `fields` : message par champ de formulaire (ex. "teamSize.max"). */
export class ApiError extends Error {
  fields: Record<string, string>;
  data: Record<string, unknown>;

  constructor(message: string, data: Record<string, unknown> = {}) {
    super(message);
    this.fields = (data.fields as Record<string, string>) ?? {};
    this.data = data;
  }
}

/** Envoie la requête avec le jeton de l'utilisateur ; lève une ApiError si l'API refuse. */
async function send(path: string, options: { method?: string; body?: unknown } = {}) {
  const token = await auth.currentUser?.getIdToken();

  let res: Response;
  try {
    res = await fetch(`${PUBLIC_API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new Error('Le serveur ne répond pas. Vérifiez votre connexion et réessayez.');
  }

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error ?? `Erreur ${res.status}`, data);
  }
  return res;
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}) {
  const res = await send(path, options);
  return (await res.json().catch(() => ({}))) as T;
}

/** Télécharge un fichier servi par l'API (ex. pièce jointe d'un litige). */
export async function apiFile(path: string) {
  return (await send(path)).blob();
}

/** Message d'erreur d'un champ, ou '' (pour aria-invalid et le texte sous le champ). */
export const fieldError = (error: unknown, key: string) =>
  error instanceof ApiError ? (error.fields[key] ?? '') : '';
