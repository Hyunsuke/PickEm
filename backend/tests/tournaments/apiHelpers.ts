// Outils des tests d'API des tournois : créer un jeu, un tournoi, lire ses sous-collections.
import request from 'supertest';
import { app, as, hours, store } from '../helpers/api.js';

export async function createGame() {
  const res = await request(app)
    .post('/games')
    .set(as('admin'))
    .send({
      name: 'Jeu de combat',
      stats: [
        { key: 'character', label: 'Personnage', type: 'choice', choices: ['Ryu', 'Ken'] },
        { key: 'kills', label: 'Kills', type: 'number' },
      ],
    });
  return res.body.id as string;
}

export const tournamentBody = (gameId: string, overrides: Record<string, unknown> = {}) => ({
  name: 'LAN de test',
  gameId,
  startAt: hours(2),
  location: { mode: 'online' },
  participantType: 'solo',
  registration: { mode: 'open', maxParticipants: 8 },
  ...overrides,
});

/** Crée un tournoi (jeu compris) et ses étapes ; par défaut une élimination simple. */
export async function createTournament(
  overrides: Record<string, unknown> = {},
  phases?: unknown[],
) {
  const gameId = await createGame();
  const res = await request(app)
    .post('/tournaments')
    .set(as('admin'))
    .send(tournamentBody(gameId, overrides));
  if (res.status !== 201) throw new Error(JSON.stringify(res.body));
  const id = res.body.id as string;
  await request(app)
    .put(`/tournaments/${id}/phases`)
    .set(as('admin'))
    .send(phases ?? [{ name: 'Arbre', format: 'single_elimination' }]);
  return id;
}

/** Documents d'une sous-collection d'un tournoi, sous forme de liste. */
export function docsOf(tournamentId: string, collection: string) {
  const prefix = `tournaments/${tournamentId}/${collection}/`;
  return [...store.docs.entries()]
    .filter(([key]) => key.startsWith(prefix) && !key.slice(prefix.length).includes('/'))
    .map(([key, value]) => ({ id: key.slice(prefix.length), ...(value as Record<string, any>) }));
}
