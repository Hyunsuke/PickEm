import { describe, expect, it } from 'vitest';
import {
  computeStandings,
  generatePhase,
  qualifiedEntrants,
  resolveTournament,
  type EngineMatch,
  type EnginePhase,
} from '../../src/tournaments/engine/index.js';
import { generate, phase, playAll, players, report, reportFfa } from './engineHelpers.js';

const ids = (match: EngineMatch) => match.slots.map((s) => s.participantId);

describe('élimination simple', () => {
  it('donne les exempts aux meilleurs seeds et les qualifie d’office', () => {
    const p = phase('single_elimination');
    const list = players(5);
    const state = resolveTournament([p], generate(p, list), list);
    const byes = state.matches.filter((m) => m.bye);
    expect(byes.map((m) => m.winnerId).sort()).toEqual(['p1', 'p2', 'p3']);
    // Au tour 2, p2 et p3 sont déjà placés.
    const round2 = state.matches.filter((m) => m.round === 2);
    expect(round2.flatMap((m) => m.slots.map((s) => s.participantId))).toEqual(
      expect.arrayContaining(['p2', 'p3']),
    );
  });

  it('joue tout le tournoi et calcule le classement final', () => {
    const p = phase('single_elimination');
    const list = players(8);
    const state = playAll([p], generate(p, list), list);
    expect(state.phaseStatus.get('ph1')).toBe('finished');
    expect(state.placements!.get('p1')).toBe(1);
    expect(state.placements!.get('p2')).toBe(2);
    expect(state.placements!.get('p3')).toBe(3);
    expect(state.placements!.get('p4')).toBe(3);
    expect(state.placements!.get('p8')).toBe(5);
  });

  it('recalcul en cascade : une correction remplace le qualifié et efface le match suivant', () => {
    const p = phase('single_elimination');
    const list = players(4);
    let state = resolveTournament([p], generate(p, list), list);
    const [semi1, semi2] = state.matches.filter((m) => m.round === 1);
    report(semi1!, 'p1');
    report(semi2!, 'p2');
    state = resolveTournament([p], state.matches, list);
    const final = state.matches.find((m) => m.round === 2)!;
    expect(final.slots.map((s) => s.participantId)).toEqual(['p1', 'p2']);
    report(final, 'p1', [3, 2]);

    // Correction : p4 avait en fait battu p1.
    const corrected = state.matches.find((m) => m.id === semi1!.id)!;
    report(corrected, 'p4');
    state = resolveTournament([p], state.matches, list);
    const newFinal = state.matches.find((m) => m.round === 2)!;
    expect(newFinal.slots.map((s) => s.participantId)).toEqual(['p4', 'p2']);
    expect(newFinal.status).toBe('upcoming');
    expect(newFinal.winnerId).toBeNull();
    expect(state.invalidated).toEqual([final.id]);
  });

  it('un disqualifié perd par forfait ses matchs suivants', () => {
    const p = phase('single_elimination');
    const list = players(4);
    let state = resolveTournament([p], generate(p, list), list);
    const [semi1] = state.matches.filter((m) => m.round === 1);
    report(semi1!, 'p1');
    const dq = list.map((x) => (x.id === 'p1' ? { ...x, disqualified: true } : x));
    state = resolveTournament([p], state.matches, dq);
    const semi2 = state.matches.filter((m) => m.round === 1)[1]!;
    report(semi2, 'p2');
    state = resolveTournament([p], state.matches, dq);
    const final = state.matches.find((m) => m.round === 2)!;
    expect(final.forfeit).toBe(true);
    expect(final.winnerId).toBe('p2');
  });
});

describe('double élimination', () => {
  it('la revanche n’est pas jouée si le vainqueur du haut gagne la grande finale', () => {
    const p = phase('double_elimination');
    const list = players(4);
    const state = playAll([p], generate(p, list), list);
    const reset = state.matches.find((m) => m.resetOf)!;
    expect(reset.skipped).toBe(true);
    expect([...state.placements!.entries()].sort()).toEqual([
      ['p1', 1],
      ['p2', 2],
      ['p3', 3],
      ['p4', 4],
    ]);
  });

  it('la revanche est jouée si le joueur venu du bas gagne la grande finale', () => {
    const p = phase('double_elimination');
    const list = players(4);
    // p2 gagne tous ses matchs sauf contre p1 au tableau principal ; puis bat p1 deux fois.
    let lostToP1 = false;
    const state = playAll([p], generate(p, list), list, (match, ids) => {
      if (ids.includes('p1') && ids.includes('p2')) {
        if (match.round > 0 && match.round <= 2 && !lostToP1) {
          lostToP1 = true;
          return 'p1';
        }
        return 'p2';
      }
      return ids.includes('p1') ? 'p1' : ids.includes('p2') ? 'p2' : ids.sort()[0]!;
    });
    const reset = state.matches.find((m) => m.resetOf)!;
    expect(reset.skipped).toBe(false);
    expect(reset.winnerId).toBe('p2');
    expect(state.placements!.get('p2')).toBe(1);
    expect(state.placements!.get('p1')).toBe(2);
  });

  it('avec exempts (6 joueurs) : tout se termine, chacun perd au plus deux fois', () => {
    const p = phase('double_elimination');
    const list = players(6);
    const state = playAll([p], generate(p, list), list);
    expect(state.phaseStatus.get('ph1')).toBe('finished');
    const losses = new Map<string, number>();
    for (const m of state.matches) {
      if (m.status !== 'finished' || m.bye || m.skipped || !m.winnerId) continue;
      for (const s of m.slots) {
        if (s.participantId && s.participantId !== m.winnerId) {
          losses.set(s.participantId, (losses.get(s.participantId) ?? 0) + 1);
        }
      }
    }
    expect(Math.max(...losses.values())).toBeLessThanOrEqual(2);
    expect(losses.get('p1') ?? 0).toBe(0);
    expect(new Set(state.placements!.keys()).size).toBe(6);
  });
});

describe('ronde suisse', () => {
  it('8 joueurs, 3 rondes, appariement par score sans revanche', () => {
    const p = phase('swiss');
    const list = players(8);
    const state = playAll([p], generate(p, list), list);
    expect(Math.max(...state.matches.map((m) => m.round))).toBe(3);
    const pairs = state.matches.map((m) => [...ids(m)].sort().join('-'));
    expect(new Set(pairs).size).toBe(pairs.length);
    // Ronde 2 : les vainqueurs de la ronde 1 se rencontrent entre eux.
    const round1Winners = new Set(
      state.matches.filter((m) => m.round === 1).map((m) => m.winnerId),
    );
    for (const m of state.matches.filter((m) => m.round === 2)) {
      const [a, b] = ids(m);
      expect(round1Winners.has(a!)).toBe(round1Winners.has(b!));
    }
    expect(state.placements!.get('p1')).toBe(1);
  });

  it('nombre impair : une exemption par ronde, jamais deux fois au même joueur', () => {
    const p = phase('swiss', { swissRounds: 4 });
    const list = players(7);
    const state = playAll([p], generate(p, list), list);
    const byes = state.matches.filter((m) => m.bye).map((m) => m.winnerId);
    expect(byes).toHaveLength(4);
    expect(new Set(byes).size).toBe(4);
  });

  it('Buchholz : somme des points des adversaires', () => {
    const p = phase('swiss', { swissRounds: 2, tiebreakers: ['buchholz'] });
    const list = players(4);
    const state = playAll([p], generate(p, list), list);
    const rows = computeStandings(
      state.matches,
      list.map((x) => x.id),
      p.settings,
      new Map(list.map((x) => [x.id, x.seed!])),
    );
    const p1 = rows.find((r) => r.participantId === 'p1')!;
    const opponents = state.matches
      .filter((m) => ids(m).includes('p1'))
      .map((m) => ids(m).find((id) => id !== 'p1')!);
    const expected = opponents.reduce(
      (sum, id) => sum + rows.find((r) => r.participantId === id)!.points,
      0,
    );
    expect(p1.buchholz).toBe(expected);
  });
});

describe('FFA', () => {
  it('points de placement et classement sur plusieurs manches', () => {
    const p = phase('ffa', { ffaRounds: 2, placementPoints: [10, 6, 3, 1] });
    const list = players(4);
    let state = resolveTournament([p], generate(p, list), list);
    const [m1, m2] = state.matches;
    reportFfa(m1!, ['p2', 'p1', 'p3', 'p4']);
    reportFfa(m2!, ['p1', 'p3', 'p2', 'p4']);
    state = resolveTournament([p], state.matches, list);
    // p1 : 6 + 10 = 16 ; p2 : 10 + 3 = 13 ; p3 : 3 + 6 = 9 ; p4 : 2.
    expect([...state.placements!.entries()].sort((a, b) => a[1] - b[1]).map((e) => e[0])).toEqual([
      'p1',
      'p2',
      'p3',
      'p4',
    ]);
  });
});

describe('qualifications entre étapes', () => {
  const groupsPhase = phase('round_robin', { groupCount: 2 }, 'poules', 1);
  const finalPhase: EnginePhase = {
    ...phase('single_elimination', {}, 'finale', 2),
    qualification: { fromPhaseId: 'poules', perGroup: 2, pairing: 'cross' },
  };
  const list = players(8);
  const groupMatches = generate(groupsPhase, list);
  const bracket = generatePhase(finalPhase, qualifiedEntrants(finalPhase, groupMatches));

  it('1er de A contre 2e de B, 1er de B contre 2e de A', () => {
    const semis = bracket.filter((m) => m.round === 1).map((m) => m.slots.map((s) => s.source));
    expect(semis).toEqual([
      [
        { type: 'qualified', phaseId: 'poules', group: 'A', rank: 1 },
        { type: 'qualified', phaseId: 'poules', group: 'B', rank: 2 },
      ],
      [
        { type: 'qualified', phaseId: 'poules', group: 'B', rank: 1 },
        { type: 'qualified', phaseId: 'poules', group: 'A', rank: 2 },
      ],
    ]);
  });

  it('les qualifiés sont placés quand la poule est terminée, et tout le tournoi se joue', () => {
    let state = resolveTournament([groupsPhase, finalPhase], [...groupMatches, ...bracket], list);
    expect(
      state.matches
        .filter((m) => m.phaseId === 'finale')
        .every((m) => ids(m).every((id) => id === null)),
    ).toBe(true);
    state = playAll([groupsPhase, finalPhase], state.matches, list);
    const semis = state.matches.filter((m) => m.phaseId === 'finale' && m.round === 1);
    // Poule A = p1, p4, p5, p8 ; poule B = p2, p3, p6, p7 (le meilleur seed gagne toujours).
    expect(semis.map(ids)).toEqual([
      ['p1', 'p3'],
      ['p2', 'p4'],
    ]);
    expect(state.placements!.get('p1')).toBe(1);
    // Les éliminés en poules sont classés après les qualifiés.
    expect(state.placements!.get('p5')).toBe(5);
  });

  it('une correction en poule change les qualifiés et efface les matchs déjà joués de l’arbre', () => {
    let state = playAll([groupsPhase, finalPhase], [...groupMatches, ...bracket], list);
    // p8 bat finalement p1 ET p4 dans la poule A : p8 devient 2e (ou 1er) de la poule.
    for (const m of state.matches.filter((m) => m.group === 'A')) {
      const pair = ids(m);
      if (pair.includes('p8') && (pair.includes('p4') || pair.includes('p5')))
        report(m, 'p8', [2, 0]);
    }
    state = resolveTournament([groupsPhase, finalPhase], state.matches, list);
    const qualifiedA = state.matches
      .filter((m) => m.phaseId === 'finale' && m.round === 1)
      .flatMap(ids);
    expect(qualifiedA).toContain('p8');
    expect(state.invalidated.length).toBeGreaterThan(0);
    expect(state.placements).toBeNull();
  });
});
