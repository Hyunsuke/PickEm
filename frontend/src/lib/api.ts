// Appel à l'API Express. Ajoute le jeton de l'utilisateur connecté et transforme
// les réponses d'erreur ({ error: message }) en Error avec ce message.
import { PUBLIC_API_URL } from '$app/env/public';
import { auth } from './firebase';

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}) {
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

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Erreur ${res.status}`);
  return data as T;
}
