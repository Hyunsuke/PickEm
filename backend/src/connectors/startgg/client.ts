// Client HTTP minimal pour l'API GraphQL de start.gg.
// Limites de start.gg : 80 requêtes par minute et 1000 objets par requête.
// https://developer.start.gg/docs/rate-limits

import { HttpError } from '../../errors.js';

const API_URL = 'https://api.start.gg/gql/alpha';

/** Erreur venant de start.gg. Renvoyée au client en 502 (service externe en échec). */
export class StartggError extends HttpError {
  constructor(message: string) {
    super(502, message);
  }
}

interface GraphqlResponse<T> {
  data?: T;
  errors?: { message: string }[];
  success?: boolean;
  message?: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createStartggClient(
  token: string | undefined,
  // 750 ms entre deux requêtes = 80 requêtes par minute au maximum.
  { minIntervalMs = 750, retryDelayMs = 15_000, maxRetries = 3 } = {},
) {
  if (!token) throw new StartggError('STARTGG_API_TOKEN manquant dans backend/.env');

  // Heure à partir de laquelle la prochaine requête a le droit de partir.
  let nextSlot = 0;

  async function waitForSlot() {
    const now = Date.now();
    const slot = Math.max(now, nextSlot);
    nextSlot = slot + minIntervalMs;
    await sleep(slot - now);
  }

  return async function request<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      await waitForSlot();

      let res: Response;
      try {
        res = await fetch(API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ query, variables }),
        });
      } catch {
        throw new StartggError('start.gg ne répond pas');
      }

      const body = (await res.json().catch(() => ({}))) as GraphqlResponse<T>;
      const rateLimited = res.status === 429 || body.message?.includes('Rate limit');

      if (rateLimited && attempt < maxRetries) {
        // On attend de plus en plus longtemps avant de réessayer.
        await sleep(retryDelayMs * (attempt + 1));
        continue;
      }
      if (rateLimited) throw new StartggError('start.gg limite les requêtes, réessayez plus tard');

      const error = body.errors?.[0]?.message ?? body.message;
      if (!res.ok || body.success === false || error || !body.data) {
        throw new StartggError(`start.gg a refusé la requête : ${error ?? `HTTP ${res.status}`}`);
      }
      return body.data;
    }
  };
}
