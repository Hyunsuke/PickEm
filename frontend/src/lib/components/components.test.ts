// Rendu des composants d'affichage d'un tournoi (sans navigateur ni Firebase).
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Bracket from './Bracket.svelte';
import GamesEditor from './GamesEditor.svelte';
import StandingsTable from './StandingsTable.svelte';
import type { Match, Phase } from '#lib/types.ts';

const names: Record<string, string> = { a: 'Alpha', b: 'Beta', c: 'Gamma', d: 'Delta' };
const nameOf = (id: string | null) => (id ? names[id]! : 'À déterminer');

describe('Bracket', () => {
  it('affiche les tours et indique le vainqueur par du texte', () => {
    const phase: Phase = { id: 'p', name: 'Arbre', order: 1, format: 'single_elimination' };
    const matches: Match[] = [
      {
        id: 'm1',
        phaseId: 'p',
        group: null,
        round: 1,
        roundName: 'Demi-finales',
        position: 0,
        status: 'finished',
        winnerId: 'a',
        forfeit: false,
        slots: [
          { participantId: 'a', score: 2 },
          { participantId: 'b', score: 0 },
        ],
      },
      {
        id: 'm2',
        phaseId: 'p',
        group: null,
        round: 2,
        roundName: 'Finale',
        position: 0,
        status: 'upcoming',
        winnerId: null,
        forfeit: false,
        slots: [
          { participantId: 'a', score: null },
          { participantId: null, score: null },
        ],
      },
    ];
    const { body } = render(Bracket, { props: { phase, matches, nameOf } });
    expect(body).toMatch(/<h4[^>]*>Demi-finales/);
    expect(body).toMatch(/<h4[^>]*>Finale/);
    expect(body).toContain('Match 1 : Alpha 2 – 0 Beta, vainqueur : Alpha.');
    // Le dessin est masqué au lecteur d'écran : la phrase le remplace, rien n'est lu deux fois.
    expect(body.match(/class="match[^>]*aria-hidden="true"/g)).toHaveLength(2);
    expect(body).toContain('À déterminer');
  });
});

describe('GamesEditor', () => {
  it('reprend les manches déjà relevées', () => {
    const match = {
      id: 'm1',
      bestOf: 3,
      slots: [
        { participantId: 'a', score: 2 },
        { participantId: 'b', score: 0 },
      ],
    } as Match;
    const { body } = render(GamesEditor, {
      props: {
        match,
        stats: [{ key: 'kills', label: 'Kills', type: 'number', choices: [] }],
        nameOf,
        games: [
          {
            number: 1,
            winnerId: 'a',
            map: 'Dust',
            stats: [{ participantId: 'a', key: 'kills', value: 17 }],
          },
        ],
      },
    });
    expect(body).toContain('value="Dust"');
    expect(body).toContain('value="17"');
  });
});

describe('StandingsTable', () => {
  it('tableau avec légende, en-têtes et une ligne par participant', () => {
    const phase: Phase = {
      id: 'p',
      name: 'Poules',
      order: 1,
      format: 'round_robin',
      standings: [
        {
          group: 'A',
          rows: [
            {
              participantId: 'c',
              rank: 1,
              played: 3,
              wins: 3,
              draws: 0,
              losses: 0,
              points: 9,
              gamesWon: 6,
              gamesLost: 1,
              buchholz: 0,
            },
            {
              participantId: 'd',
              rank: 2,
              played: 3,
              wins: 1,
              draws: 0,
              losses: 2,
              points: 3,
              gamesWon: 2,
              gamesLost: 4,
              buchholz: 0,
            },
          ],
        },
      ],
    };
    const { body } = render(StandingsTable, { props: { phase, nameOf } });
    expect(body).toContain('<caption');
    expect(body).toContain('poule A');
    expect(body).toMatch(/<th scope="row"[^>]*>Gamma<\/th>/);
    expect(body).toContain('6 – 1 (+5)');
    expect(body).toContain('2 – 4 (-2)');
  });
});
