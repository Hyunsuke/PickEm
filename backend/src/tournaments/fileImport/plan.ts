// Vérification d'un fichier d'import et calcul de ses effets, sans rien écrire (aperçu).
// Les résultats sont rejoués dans l'ordre du fichier avec le moteur, exactement comme
// une saisie : un résultat peut donc qualifier un participant pour la ligne suivante.

import { resolveTournament, type EngineMatch, type EnginePhase } from '../engine/index.js';
import { validateFields, type CustomField, type ParticipantStatus } from '../model.js';
import { recordResult, ResultError } from '../results.js';
import type { ImportError, ParsedFile } from './parse.js';

export interface ImportContext {
  started: boolean;
  participantType: 'solo' | 'team';
  teamSize: { min: number; max: number } | null;
  customFields: CustomField[];
  maxParticipants: number;
  phases: EnginePhase[];
  matches: EngineMatch[];
  participants: { id: string; name: string; seed: number | null; status: ParticipantStatus }[];
}

export interface ImportPlan {
  errors: ImportError[];
  add: {
    name: string;
    seed: number | null;
    members: string[];
    fields: Record<string, string | number>;
  }[];
  update: {
    id: string;
    name: string;
    seed: number | null;
    fields: Record<string, string | number>;
  }[];
  results: { location: string; matchId: string; summary: string }[];
  /** État des matchs une fois tous les résultats du fichier appliqués. */
  matches: EngineMatch[];
}

const normalize = (name: string) => name.trim().toLowerCase();

export function planImport(file: ParsedFile, context: ImportContext): ImportPlan {
  const errors = [...file.errors];
  const plan: ImportPlan = { errors, add: [], update: [], results: [], matches: context.matches };
  const existing = new Map(context.participants.map((p) => [normalize(p.name), p]));

  // --- Participants ---
  if (file.participants.length > 0 && context.started) {
    errors.push({
      location: file.participants[0]!.location,
      message: 'Tournoi déjà lancé : les participants ne peuvent plus être importés',
    });
  } else {
    const seen = new Set<string>();
    for (const row of file.participants) {
      if (!row.name) continue;
      const key = normalize(row.name);
      if (seen.has(key)) {
        errors.push({
          location: row.location,
          message: `« ${row.name} » apparaît deux fois dans le fichier`,
        });
        continue;
      }
      seen.add(key);
      if (context.participantType === 'team' && context.teamSize) {
        const { min, max } = context.teamSize;
        if (row.members.length < min || row.members.length > max) {
          errors.push({
            location: row.location,
            message: `L’équipe « ${row.name} » a ${row.members.length} membres, il en faut entre ${min} et ${max}`,
          });
        }
      }
      const { clean, errors: fieldErrors } = validateFields(context.customFields, row.fields);
      for (const message of Object.values(fieldErrors))
        errors.push({ location: row.location, message });
      const current = existing.get(key);
      if (current)
        plan.update.push({ id: current.id, name: row.name, seed: row.seed, fields: clean });
      else plan.add.push({ name: row.name, seed: row.seed, members: row.members, fields: clean });
    }
    const active = context.participants.filter((p) =>
      ['registered', 'checked_in'].includes(p.status),
    ).length;
    if (active + plan.add.length > context.maxParticipants) {
      errors.push({
        location: 'fichier',
        message: `Trop de participants : ${active + plan.add.length} pour ${context.maxParticipants} places. Augmentez le nombre de places ou retirez des lignes`,
      });
    }
  }

  // --- Résultats ---
  if (file.results.length > 0 && !context.started) {
    errors.push({
      location: file.results[0]!.location,
      message: 'Lancez le tournoi (génération des matchs) avant d’importer des résultats',
    });
    return plan;
  }
  const engineParticipants = context.participants.map((p) => ({
    id: p.id,
    seed: p.seed,
    disqualified: p.status === 'disqualified',
  }));
  const nameOf = new Map(context.participants.map((p) => [p.id, p.name]));
  let matches = context.matches;

  for (const row of file.results) {
    const phase =
      context.phases.find((p) => normalize(p.name) === normalize(row.phase)) ??
      (context.phases.length === 1 && !row.phase ? context.phases[0] : undefined);
    if (!phase) {
      errors.push({
        location: row.location,
        message: `Étape « ${row.phase} » inconnue. Étapes du tournoi : ${context.phases.map((p) => p.name).join(', ')}`,
      });
      continue;
    }
    const ids: string[] = [];
    for (const name of row.participants) {
      const participant = existing.get(normalize(name));
      if (participant) ids.push(participant.id);
      else
        errors.push({
          location: row.location,
          message: `Participant « ${name} » inconnu dans ce tournoi`,
        });
    }
    if (ids.length !== row.participants.length) continue;

    const sameSet = (match: EngineMatch) => {
      const present = match.slots
        .map((s) => s.participantId)
        .filter((id): id is string => id !== null);
      return present.length === ids.length && ids.every((id) => present.includes(id));
    };
    const candidates = matches.filter(
      (m) => m.phaseId === phase.id && !m.bye && !m.skipped && sameSet(m),
    );
    const match = candidates.find((m) => m.status !== 'finished') ?? candidates[0];
    if (!match) {
      errors.push({
        location: row.location,
        message: `Aucun match entre ${row.participants.join(' et ')} dans « ${phase.name} » (affiche différente ou match pas encore généré)`,
      });
      continue;
    }

    // Les scores du fichier suivent l'ordre des noms ; on les remet dans l'ordre des emplacements.
    const scores = row.scores
      ? (match.slots.map((slot) => row.scores![ids.indexOf(slot.participantId!)]!) as [
          number,
          number,
        ])
      : null;
    try {
      const updated = recordResult(
        match,
        { scores, ranking: row.ranking ? ids : null, games: null },
        phase.format,
        phase.settings,
        null,
      );
      matches = resolveTournament(
        context.phases,
        matches.map((m) => (m.id === match.id ? updated : m)),
        engineParticipants,
      ).matches;
      const summary = row.ranking
        ? `${match.roundName} : ${row.ranking.join(' > ')}`
        : `${match.roundName} : ${nameOf.get(ids[0]!)} ${row.scores![0]}-${row.scores![1]} ${nameOf.get(ids[1]!)}`;
      plan.results.push({ location: row.location, matchId: match.id, summary });
    } catch (error) {
      if (!(error instanceof ResultError)) throw error;
      errors.push({ location: row.location, message: error.message });
    }
  }
  plan.matches = matches;
  return plan;
}
