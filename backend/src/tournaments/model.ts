// Tournois internes : schémas de validation et forme des documents Firestore.
// Référence : docs/technique/modele-donnees.md.

import { z } from 'zod';
import { DEFAULT_SETTINGS, type EngineMatch } from './engine/index.js';
import { isoDate } from '../validation.js';
import type { EvidenceFileInfo } from './evidence.js';

const customFieldSchema = z
  .object({
    key: z.string().regex(/^[a-z][a-z0-9_]*$/, 'Clé en minuscules, chiffres et _ (ex. « rang »)'),
    label: z.string().trim().min(1, 'Libellé obligatoire').max(60),
    type: z.enum(['text', 'number', 'choice']),
    required: z.boolean().default(false),
    choices: z.array(z.string().trim().min(1)).default([]),
  })
  .refine((field) => field.type !== 'choice' || field.choices.length > 0, {
    message: 'Ajoutez au moins un choix',
    path: ['choices'],
  });

export type CustomField = z.infer<typeof customFieldSchema>;

/** Valide les champs personnalisés : obligatoires, nombres, listes de choix. */
export function validateFields(definitions: CustomField[], values: Record<string, unknown>) {
  const errors: Record<string, string> = {};
  const clean: Record<string, string | number> = {};
  for (const field of definitions) {
    const raw = values[field.key];
    const empty = raw === undefined || raw === null || String(raw).trim() === '';
    if (empty) {
      if (field.required) errors[`fields.${field.key}`] = `« ${field.label} » est obligatoire`;
      continue;
    }
    if (field.type === 'number') {
      const value = Number(raw);
      if (!Number.isFinite(value))
        errors[`fields.${field.key}`] = `« ${field.label} » doit être un nombre`;
      else clean[field.key] = value;
    } else if (field.type === 'choice' && !field.choices.includes(String(raw))) {
      errors[`fields.${field.key}`] =
        `Choisissez une valeur de la liste : ${field.choices.join(', ')}`;
    } else {
      clean[field.key] = String(raw).trim().slice(0, 100);
    }
  }
  return { clean, errors };
}

export const tournamentSchema = z
  .object({
    name: z.string().trim().min(3, 'Le nom doit faire au moins 3 caractères').max(120),
    gameId: z.string().min(1, 'Choisissez un jeu'),
    startAt: isoDate,
    endAt: isoDate.nullable().default(null),
    location: z
      .object({
        mode: z.enum(['online', 'onsite', 'hybrid']),
        address: z.string().trim().max(200).nullable().default(null),
      })
      .refine((l) => l.mode === 'online' || !!l.address, {
        message: 'Indiquez l’adresse pour un tournoi en présentiel ou mixte',
        path: ['address'],
      }),
    visibility: z.enum(['public', 'invite']).default('public'),
    description: z.string().max(5000).default(''),
    rules: z.string().max(20000).default(''),
    participantType: z.enum(['solo', 'team']),
    teamSize: z
      .object({
        min: z.number().int().min(1, 'Au moins 1 titulaire'),
        max: z.number().int().max(20),
      })
      .refine((t) => t.max >= t.min, {
        message:
          'La taille maximale (titulaires + remplaçants) doit être au moins égale au minimum',
        path: ['max'],
      })
      .nullable()
      .default(null),
    registration: z.object({
      mode: z.enum(['open', 'approval']).default('open'),
      maxParticipants: z.number().int().min(2, 'Au moins 2 places').max(1024),
      closesAt: isoDate.nullable().default(null),
    }),
    customFields: z.array(customFieldSchema).max(10).default([]),
    checkIn: z
      .object({ opensAt: isoDate, closesAt: isoDate })
      .refine((c) => c.closesAt > c.opensAt, {
        message: 'La fin du check-in doit être après son ouverture',
        path: ['closesAt'],
      })
      .nullable()
      .default(null),
    isTemplate: z.boolean().default(false),
  })
  .refine((t) => t.participantType === 'solo' || t.teamSize, {
    message: 'Indiquez la taille des équipes',
    path: ['teamSize'],
  })
  .refine((t) => !t.endAt || t.endAt >= t.startAt, {
    message: 'La fin doit être après le début',
    path: ['endAt'],
  })
  .refine((t) => !t.checkIn || t.checkIn.closesAt <= t.startAt, {
    message: 'Le check-in doit se terminer avant le début du tournoi',
    path: ['checkIn', 'closesAt'],
  });

export type TournamentConfig = z.infer<typeof tournamentSchema>;

const tiebreaker = z.enum(['head_to_head', 'game_difference', 'games_won', 'buchholz', 'seed']);
const bestOf = z
  .number()
  .int()
  .min(1)
  .max(9)
  .refine((n) => n % 2 === 1, 'Choisissez un nombre impair de manches (BO1, BO3, BO5…)');

export const settingsSchema = z.object({
  bestOf: bestOf.default(DEFAULT_SETTINGS.bestOf),
  bestOfByRound: z.record(z.string().regex(/^-?\d+$/), bestOf).default({}),
  points: z
    .object({ win: z.number().int(), draw: z.number().int(), loss: z.number().int() })
    .default(DEFAULT_SETTINGS.points),
  placementPoints: z.array(z.number().int().min(0)).default(DEFAULT_SETTINGS.placementPoints),
  tiebreakers: z.array(tiebreaker).default(DEFAULT_SETTINGS.tiebreakers),
  seeding: z.enum(['auto', 'manual']).default(DEFAULT_SETTINGS.seeding),
  groupCount: z.number().int().min(1).max(32).default(DEFAULT_SETTINGS.groupCount),
  swissRounds: z.number().int().min(1).max(15).nullable().default(null),
  lobbySize: z.number().int().min(2).max(100).nullable().default(null),
  ffaRounds: z.number().int().min(1).max(20).default(DEFAULT_SETTINGS.ffaRounds),
  grandFinalReset: z.boolean().default(true),
});

export const phaseSchema = z.object({
  name: z.string().trim().min(1, 'Nom de l’étape obligatoire').max(60),
  format: z.enum(['single_elimination', 'double_elimination', 'round_robin', 'swiss', 'ffa']),
  settings: settingsSchema.default(settingsSchema.parse({})),
  qualification: z
    .object({
      /** Index (0, 1…) de l'étape d'où viennent les qualifiés, dans la liste envoyée. */
      fromPhase: z.number().int().min(0),
      perGroup: z.number().int().min(1).max(64),
      pairing: z.enum(['cross', 'standard']).default('standard'),
    })
    .nullable()
    .default(null),
});

export const phasesSchema = z
  .array(phaseSchema)
  .min(1, 'Ajoutez au moins une étape')
  .max(5)
  .superRefine((phases, ctx) => {
    phases.forEach((phase, index) => {
      const q = phase.qualification;
      if (index === 0 && q) {
        ctx.addIssue({
          code: 'custom',
          message: 'La première étape ne peut pas recevoir de qualifiés',
          path: [index, 'qualification'],
        });
      }
      if (index > 0 && !q) {
        ctx.addIssue({
          code: 'custom',
          message: 'Indiquez d’où viennent les qualifiés de cette étape',
          path: [index, 'qualification'],
        });
      }
      if (q && q.fromPhase >= index) {
        ctx.addIssue({
          code: 'custom',
          message: 'Les qualifiés doivent venir d’une étape précédente',
          path: [index, 'qualification', 'fromPhase'],
        });
      }
      const from = q ? phases[q.fromPhase] : undefined;
      if (from && (from.format === 'single_elimination' || from.format === 'double_elimination')) {
        ctx.addIssue({
          code: 'custom',
          message: 'Les qualifiés viennent d’une étape avec classement : poules, suisse ou FFA',
          path: [index, 'qualification', 'fromPhase'],
        });
      }
    });
  });

/** Statuts d'une inscription. */
export type ParticipantStatus =
  | 'pending' // en attente de validation par l'admin
  | 'registered'
  | 'waitlist'
  | 'checked_in'
  | 'absent' // pas fait le check-in : remplacé par la liste d'attente
  | 'withdrawn'
  | 'rejected'
  | 'disqualified';

export interface Member {
  userId: string | null;
  name: string;
  role: 'starter' | 'sub';
}

/** Document `tournaments/{id}/participants/{participantId}` d'un tournoi interne. */
export interface ParticipantDoc {
  name: string;
  seed: number | null;
  placement: number | null;
  status: ParticipantStatus;
  /** Comptes liés : le joueur solo, ou les membres de l'équipe (pour les recherches). */
  memberIds: string[];
  captainId: string | null;
  members: Member[];
  fields: Record<string, string | number>;
  registeredAt: Date;
  checkedInAt: Date | null;
}

/** Document `tournaments/{id}/matches/{matchId}` d'un tournoi interne. */
export type MatchDoc = EngineMatch & {
  startAt: Date | null;
  durationMinutes: number | null;
  station: string | null;
  /** Déclarations des participants, par participantId (double confirmation). */
  reports: Record<
    string,
    {
      scores: number[] | null;
      ranking: string[] | null;
      games?: EngineMatch['games'];
      by: string;
      at: Date;
    }
  >;
  dispute: {
    status: 'open' | 'resolved';
    reason: string;
    evidenceUrl: string | null;
    /** Pièce jointe (contenu dans disputeEvidence/{id}, servi par l'API). */
    evidenceFile?: EvidenceFileInfo | null;
    openedBy: string;
    openedAt: Date;
    decision: string | null;
  } | null;
  forfeitReason: 'forfeit' | 'disqualification' | 'late' | null;
};
