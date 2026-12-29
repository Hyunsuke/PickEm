// Enregistrement d'un résultat dans un match (fonction pure, sans Firestore).
// Utilisé par la saisie de l'admin, la double confirmation des joueurs, les litiges et
// l'import de fichier : toutes les sources passent par la même validation.

import { z } from 'zod';
import type { GameDefinition } from '../games/routes.js';
import type { EngineFormat, EngineMatch, PhaseSettings } from './engine/index.js';

export const resultSchema = z
  .object({
    /** Duel : manches gagnées par chaque emplacement, dans l'ordre des emplacements. */
    scores: z.array(z.number().int().min(0).max(99)).length(2).nullable().default(null),
    /** FFA : participantId dans l'ordre d'arrivée (1er, 2e…). */
    ranking: z.array(z.string()).min(2).nullable().default(null),
    /** Manches et statistiques. Absentes : celles déjà enregistrées sont gardées. [] les efface. */
    games: z
      .array(
        z.object({
          number: z.number().int().min(1),
          winnerId: z.string().nullable().default(null),
          map: z.string().max(80).nullable().default(null),
          stats: z
            .array(
              z.object({
                participantId: z.string(),
                key: z.string(),
                value: z.union([z.string().max(80), z.number()]),
              }),
            )
            .max(200)
            .default([]),
        }),
      )
      .max(9)
      .nullable()
      .default(null),
  })
  .refine((r) => (r.scores === null) !== (r.ranking === null), {
    message: 'Indiquez soit le score (duel), soit l’ordre d’arrivée (FFA)',
  });

export type ResultInput = z.infer<typeof resultSchema>;

export class ResultError extends Error {}

const present = (match: EngineMatch) =>
  match.slots.map((slot) => slot.participantId).filter((id): id is string => id !== null);

/** Vérifie qu'un match peut recevoir un résultat (affiche connue, pas un exempt). */
export function assertPlayable(match: EngineMatch) {
  if (match.bye || match.skipped) throw new ResultError('Ce match n’est pas joué (exempt)');
  if (match.slots.some((slot) => slot.participantId === null)) {
    throw new ResultError('Les participants de ce match ne sont pas encore connus');
  }
}

/** Manches déjà relevées, sans celles que le nouveau score rend impossibles (2-1 corrigé en 2-0). */
function keptGames(match: EngineMatch, { scores }: ResultInput) {
  return scores && match.bestOf > 1 ? match.games.slice(0, scores[0]! + scores[1]!) : match.games;
}

/**
 * Applique un résultat à une copie du match et la renvoie.
 * Lève une ResultError (message clair, avec la correction attendue) si le résultat
 * n'est pas cohérent avec le format, le BO ou les statistiques du jeu.
 */
export function recordResult(
  match: EngineMatch,
  input: ResultInput,
  format: EngineFormat,
  settings: PhaseSettings,
  game: Pick<GameDefinition, 'stats'> | null,
): EngineMatch {
  assertPlayable(match);
  const next = structuredClone(match);
  const ids = present(match);

  if (format === 'ffa') {
    if (!input.ranking) throw new ResultError('FFA : indiquez l’ordre d’arrivée des participants');
    const ranking = input.ranking;
    if (ranking.length !== ids.length || new Set(ranking).size !== ranking.length) {
      throw new ResultError('Classez chaque participant du match une seule fois');
    }
    if (ranking.some((id) => !ids.includes(id))) {
      throw new ResultError('Le classement contient un participant qui ne joue pas ce match');
    }
    for (const slot of next.slots) {
      const place = ranking.indexOf(slot.participantId!) + 1;
      slot.placement = place;
      slot.score = settings.placementPoints[place - 1] ?? 0;
    }
    next.winnerId = ranking[0]!;
  } else {
    if (!input.scores) throw new ResultError('Indiquez le score des deux participants');
    const [a, b] = input.scores as [number, number];
    const toWin = Math.ceil(match.bestOf / 2);
    const drawAllowed = format === 'round_robin' || format === 'swiss';
    if (a === b && !drawAllowed) {
      throw new ResultError('Match nul impossible dans un arbre : il faut un vainqueur');
    }
    if (match.bestOf > 1 && a !== b && Math.max(a, b) !== toWin) {
      throw new ResultError(
        `En BO${match.bestOf}, le vainqueur doit avoir ${toWin} manches (ex. ${toWin}-${toWin - 1})`,
      );
    }
    if (match.bestOf > 1 && a + b > match.bestOf) {
      throw new ResultError(`En BO${match.bestOf}, il y a au plus ${match.bestOf} manches`);
    }
    next.slots[0]!.score = a;
    next.slots[1]!.score = b;
    next.winnerId = a === b ? null : a > b ? ids[0]! : ids[1]!;
  }

  // Manches et statistiques : les clés doivent exister dans la définition du jeu.
  const stats = new Map((game?.stats ?? []).map((stat) => [stat.key, stat]));
  const games = input.games ?? keptGames(match, input);
  for (const played of games) {
    if (played.winnerId && !ids.includes(played.winnerId)) {
      throw new ResultError(`Manche ${played.number} : vainqueur inconnu dans ce match`);
    }
    for (const stat of played.stats) {
      const definition = stats.get(stat.key);
      if (!definition) {
        throw new ResultError(
          `Manche ${played.number} : statistique « ${stat.key} » non déclarée pour ce jeu`,
        );
      }
      if (!ids.includes(stat.participantId)) {
        throw new ResultError(
          `Manche ${played.number} : statistique d’un participant absent du match`,
        );
      }
      if (definition.type === 'number' && typeof stat.value !== 'number') {
        throw new ResultError(
          `Manche ${played.number} : « ${definition.label} » doit être un nombre`,
        );
      }
      if (definition.type === 'choice' && !definition.choices.includes(String(stat.value))) {
        throw new ResultError(
          `Manche ${played.number} : « ${stat.value} » n’est pas dans la liste de « ${definition.label} »`,
        );
      }
    }
  }

  next.games = games;
  next.status = 'finished';
  next.forfeit = false;
  return next;
}

/** Forfait, disqualification ou retard : les autres participants gagnent. */
export function recordForfeit(match: EngineMatch, loserId: string): EngineMatch {
  assertPlayable(match);
  const ids = present(match);
  if (!ids.includes(loserId)) throw new ResultError('Ce participant ne joue pas ce match');
  const next = structuredClone(match);
  const others = ids.filter((id) => id !== loserId);
  next.winnerId = others.length === 1 ? others[0]! : null;
  next.status = 'finished';
  next.forfeit = true;
  next.games = [];
  for (const slot of next.slots) {
    slot.score = null;
    if (slot.placement !== undefined) slot.placement = null;
  }
  return next;
}
