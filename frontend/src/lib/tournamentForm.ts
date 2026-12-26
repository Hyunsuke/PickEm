// Conversion entre le formulaire de tournoi (valeurs texte des champs) et le corps
// attendu par l'API. Fonctions pures, testées dans tournamentForm.test.ts.
import {
  fromLocalInput,
  toLocalInput,
  type CustomField,
  type Phase,
  type Tiebreaker,
  type Tournament,
} from './types';

export interface CustomFieldForm {
  key: string;
  label: string;
  type: CustomField['type'];
  required: boolean;
  choices: string;
}

export interface TournamentForm {
  name: string;
  gameId: string;
  startAt: string;
  endAt: string;
  locationMode: 'online' | 'onsite' | 'hybrid';
  address: string;
  visibility: 'public' | 'invite';
  description: string;
  rules: string;
  participantType: 'solo' | 'team';
  teamMin: number;
  teamMax: number;
  registrationMode: 'open' | 'approval';
  maxParticipants: number;
  registrationClosesAt: string;
  customFields: CustomFieldForm[];
  checkIn: boolean;
  checkInOpensAt: string;
  checkInClosesAt: string;
  isTemplate: boolean;
}

export interface PhaseForm {
  name: string;
  format: 'single_elimination' | 'double_elimination' | 'round_robin' | 'swiss' | 'ffa';
  bestOf: number;
  /** Ex. « 3:5, -4:3 » = tour 3 en BO5, tour -4 (perdants) en BO3. */
  bestOfByRound: string;
  win: number;
  draw: number;
  loss: number;
  /** Ex. « 10, 7, 5, 4 ». */
  placementPoints: string;
  tiebreakers: Tiebreaker[];
  seeding: 'auto' | 'manual';
  groupCount: number;
  swissRounds: string;
  lobbySize: string;
  ffaRounds: number;
  grandFinalReset: boolean;
  /** Index de l'étape d'où viennent les qualifiés ('' = aucune). */
  fromPhase: string;
  perGroup: number;
  pairing: 'cross' | 'standard';
}

export const emptyTournament = (): TournamentForm => ({
  name: '',
  gameId: '',
  startAt: '',
  endAt: '',
  locationMode: 'online',
  address: '',
  visibility: 'public',
  description: '',
  rules: '',
  participantType: 'solo',
  teamMin: 5,
  teamMax: 7,
  registrationMode: 'open',
  maxParticipants: 16,
  registrationClosesAt: '',
  customFields: [],
  checkIn: false,
  checkInOpensAt: '',
  checkInClosesAt: '',
  isTemplate: false,
});

export const emptyPhase = (index: number): PhaseForm => ({
  name: index === 0 ? 'Arbre' : `Étape ${index + 1}`,
  format: 'single_elimination',
  bestOf: 1,
  bestOfByRound: '',
  win: 3,
  draw: 1,
  loss: 0,
  placementPoints: '10, 7, 5, 4, 3, 2, 1',
  tiebreakers: ['head_to_head', 'game_difference', 'buchholz'],
  seeding: 'auto',
  groupCount: 1,
  swissRounds: '',
  lobbySize: '',
  ffaRounds: 3,
  grandFinalReset: true,
  fromPhase: index === 0 ? '' : String(index - 1),
  perGroup: 2,
  pairing: 'cross',
});

export function tournamentToForm(t: Tournament): TournamentForm {
  return {
    name: t.name,
    gameId: t.gameId ?? '',
    startAt: toLocalInput(t.startAt),
    endAt: toLocalInput(t.endAt),
    locationMode: t.location?.mode ?? 'online',
    address: t.location?.address ?? '',
    visibility: t.visibility ?? 'public',
    description: t.description ?? '',
    rules: t.rules ?? '',
    participantType: t.participantType ?? 'solo',
    teamMin: t.teamSize?.min ?? 5,
    teamMax: t.teamSize?.max ?? 7,
    registrationMode: t.registration?.mode ?? 'open',
    maxParticipants: t.registration?.maxParticipants ?? 16,
    registrationClosesAt: toLocalInput(t.registration?.closesAt),
    customFields: (t.customFields ?? []).map((f) => ({ ...f, choices: f.choices.join('\n') })),
    checkIn: !!t.checkIn,
    checkInOpensAt: toLocalInput(t.checkIn?.opensAt),
    checkInClosesAt: toLocalInput(t.checkIn?.closesAt),
    isTemplate: !!t.isTemplate,
  };
}

export function tournamentBody(form: TournamentForm) {
  return {
    name: form.name,
    gameId: form.gameId,
    startAt: fromLocalInput(form.startAt),
    endAt: fromLocalInput(form.endAt),
    location: { mode: form.locationMode, address: form.address.trim() || null },
    visibility: form.visibility,
    description: form.description,
    rules: form.rules,
    participantType: form.participantType,
    teamSize: form.participantType === 'team' ? { min: form.teamMin, max: form.teamMax } : null,
    registration: {
      mode: form.registrationMode,
      maxParticipants: form.maxParticipants,
      closesAt: fromLocalInput(form.registrationClosesAt),
    },
    customFields: form.customFields.map((f) => ({
      key: f.key.trim(),
      label: f.label,
      type: f.type,
      required: f.required,
      choices:
        f.type === 'choice'
          ? f.choices
              .split('\n')
              .map((c) => c.trim())
              .filter(Boolean)
          : [],
    })),
    checkIn: form.checkIn
      ? {
          opensAt: fromLocalInput(form.checkInOpensAt),
          closesAt: fromLocalInput(form.checkInClosesAt),
        }
      : null,
    isTemplate: form.isTemplate,
  };
}

const numbers = (text: string) =>
  text
    .split(/[,;\s]+/)
    .filter(Boolean)
    .map(Number);

export function phaseToForm(phase: Phase, all: Phase[]): PhaseForm {
  const s = phase.settings;
  const base = emptyPhase(phase.order - 1);
  if (!s) return { ...base, name: phase.name };
  const ordered = [...all].sort((a, b) => a.order - b.order);
  const from = phase.qualification
    ? ordered.findIndex((p) => p.id === phase.qualification!.fromPhaseId)
    : -1;
  return {
    name: phase.name,
    format: phase.format as PhaseForm['format'],
    bestOf: s.bestOf,
    bestOfByRound: Object.entries(s.bestOfByRound)
      .map(([round, bo]) => `${round}:${bo}`)
      .join(', '),
    win: s.points.win,
    draw: s.points.draw,
    loss: s.points.loss,
    placementPoints: s.placementPoints.join(', '),
    tiebreakers: s.tiebreakers.filter((t) => t !== 'seed'),
    seeding: s.seeding,
    groupCount: s.groupCount,
    swissRounds: s.swissRounds ? String(s.swissRounds) : '',
    lobbySize: s.lobbySize ? String(s.lobbySize) : '',
    ffaRounds: s.ffaRounds,
    grandFinalReset: s.grandFinalReset,
    fromPhase: from >= 0 ? String(from) : '',
    perGroup: phase.qualification?.perGroup ?? 2,
    pairing: phase.qualification?.pairing ?? 'cross',
  };
}

export function phasesBody(phases: PhaseForm[]) {
  return phases.map((p) => ({
    name: p.name,
    format: p.format,
    settings: {
      bestOf: p.bestOf,
      bestOfByRound: Object.fromEntries(
        p.bestOfByRound
          .split(',')
          .map((pair) => pair.split(':').map((x) => x.trim()))
          .filter((pair) => pair.length === 2 && pair[0] && pair[1])
          .map(([round, bo]) => [round, Number(bo)]),
      ),
      points: { win: p.win, draw: p.draw, loss: p.loss },
      placementPoints: numbers(p.placementPoints),
      tiebreakers: [...p.tiebreakers, 'seed'],
      seeding: p.seeding,
      groupCount: p.groupCount,
      swissRounds: p.swissRounds ? Number(p.swissRounds) : null,
      lobbySize: p.lobbySize ? Number(p.lobbySize) : null,
      ffaRounds: p.ffaRounds,
      grandFinalReset: p.grandFinalReset,
    },
    qualification:
      p.fromPhase === ''
        ? null
        : { fromPhase: Number(p.fromPhase), perGroup: p.perGroup, pairing: p.pairing },
  }));
}
