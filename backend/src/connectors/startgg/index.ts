// Connecteur start.gg : recherche (par nom ou URL) et récupération complète d'un tournoi.

import type { Connector } from '../types.js';
import { HttpError } from '../../errors.js';
import { createStartggClient } from './client.js';
import {
  toSearchResult,
  toTournament,
  type RawEntrant,
  type RawEvent,
  type RawEventSummary,
  type RawSet,
} from './mapper.js';
import { EVENT, EVENT_ENTRANTS, EVENT_SETS, SEARCH_BY_NAME, SEARCH_BY_SLUG } from './queries.js';

// Nombre d'éléments par page, pour rester sous 1000 objets par requête.
// start.gg compte les objets réellement renvoyés. Pire cas d'un set en BO5 avec personnages :
// 1 set + 2 emplacements × 5 + 5 manches × 8 ≈ 51 objets, donc 19 sets au maximum.
// Un participant compte 3 objets.
const ENTRANTS_PER_PAGE = 200;
const SETS_PER_PAGE = 15;

interface Page<T> {
  pageInfo: { totalPages: number | null } | null;
  nodes: T[] | null;
}

/**
 * Lit une URL start.gg, ex. https://www.start.gg/tournament/mon-tournoi/event/melee-singles/overview.
 * Renvoie null si le texte n'est pas une URL de tournoi start.gg.
 */
export function parseStartggUrl(text: string) {
  const match = text.match(/start\.gg\/tournament\/([^/?#\s]+)(?:\/event\/([^/?#\s]+))?/);
  if (!match?.[1]) return null;
  return { tournamentSlug: match[1], eventSlug: match[2] ?? null };
}

export function createStartggConnector(
  token: string | undefined,
  clientOptions?: Parameters<typeof createStartggClient>[1],
): Connector {
  const request = createStartggClient(token, clientOptions);

  // Récupère toutes les pages d'une liste paginée de l'event.
  async function fetchAllPages<T>(
    query: string,
    eventId: string,
    perPage: number,
    pick: (event: Record<string, Page<T>>) => Page<T> | undefined,
  ): Promise<T[]> {
    const items: T[] = [];
    for (let page = 1; ; page++) {
      const data = await request<{ event: Record<string, Page<T>> | null }>(query, {
        id: eventId,
        page,
        perPage,
      });
      const result = data.event ? pick(data.event) : undefined;
      items.push(...(result?.nodes ?? []));
      if (page >= (result?.pageInfo?.totalPages ?? 0)) return items;
    }
  }

  return {
    source: 'startgg',

    async search(text) {
      const url = parseStartggUrl(text);

      if (url) {
        const data = await request<{
          tournament: { name: string; events: RawEventSummary[] | null } | null;
        }>(SEARCH_BY_SLUG, { slug: url.tournamentSlug });
        const tournament = data.tournament;
        if (!tournament) return [];
        return (tournament.events ?? [])
          .filter((event) => !url.eventSlug || event.slug.endsWith(`/event/${url.eventSlug}`))
          .map((event) => toSearchResult(event, tournament.name));
      }

      const data = await request<{
        tournaments: { nodes: { name: string; events: RawEventSummary[] | null }[] | null } | null;
      }>(SEARCH_BY_NAME, { name: text });
      return (data.tournaments?.nodes ?? []).flatMap((tournament) =>
        (tournament.events ?? []).map((event) => toSearchResult(event, tournament.name)),
      );
    },

    async fetchTournament(eventId) {
      const data = await request<{ event: RawEvent | null }>(EVENT, { id: eventId });
      if (!data.event) throw new HttpError(404, `Tournoi start.gg ${eventId} introuvable`);

      const entrants = await fetchAllPages<RawEntrant>(
        EVENT_ENTRANTS,
        eventId,
        ENTRANTS_PER_PAGE,
        (event) => event.entrants,
      );
      const sets = await fetchAllPages<RawSet>(
        EVENT_SETS,
        eventId,
        SETS_PER_PAGE,
        (event) => event.sets,
      );

      return toTournament(data.event, entrants, sets);
    },
  };
}
