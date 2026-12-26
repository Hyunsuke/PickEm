import { describe, expect, it } from 'vitest';
import { emptyPhase, emptyTournament, phasesBody, tournamentBody } from './tournamentForm';

describe('formulaire de tournoi → API', () => {
  it('pas de taille d’équipe en solo, pas de check-in si décoché', () => {
    const body = tournamentBody({ ...emptyTournament(), name: 'LAN', startAt: '2027-01-20T18:00' });
    expect(body.teamSize).toBeNull();
    expect(body.checkIn).toBeNull();
    expect(body.startAt).toBe(new Date('2027-01-20T18:00').toISOString());
    expect(body.endAt).toBeNull();
  });

  it('équipes et champs personnalisés à choix', () => {
    const body = tournamentBody({
      ...emptyTournament(),
      participantType: 'team',
      teamMin: 2,
      teamMax: 3,
      customFields: [
        { key: ' rang ', label: 'Rang', type: 'choice', required: true, choices: 'Or\n\nArgent ' },
      ],
    });
    expect(body.teamSize).toEqual({ min: 2, max: 3 });
    expect(body.customFields[0]).toEqual({
      key: 'rang',
      label: 'Rang',
      type: 'choice',
      required: true,
      choices: ['Or', 'Argent'],
    });
  });
});

describe('étapes → API', () => {
  it('BO par tour, barème FFA, qualification et seed en dernier départage', () => {
    const [first, second] = phasesBody([
      { ...emptyPhase(0), format: 'round_robin', groupCount: 2 },
      { ...emptyPhase(1), bestOfByRound: '2:5, -3 : 3', placementPoints: '10, 6 3' },
    ]);
    expect(first!.qualification).toBeNull();
    expect(second!.qualification).toEqual({ fromPhase: 0, perGroup: 2, pairing: 'cross' });
    expect(second!.settings.bestOfByRound).toEqual({ '2': 5, '-3': 3 });
    expect(second!.settings.placementPoints).toEqual([10, 6, 3]);
    expect(second!.settings.tiebreakers.at(-1)).toBe('seed');
  });
});
