import { expect, it } from 'vitest';
import { earnedBadges, titleOf } from './badges';
import { groupRows, type Group } from './groups';

const group: Group = {
  id: 'g',
  name: 'Amis',
  ownerId: 'a',
  memberIds: ['a', 'b', 'c'],
  members: [
    { userId: 'a', name: 'Ana' },
    { userId: 'b', name: 'Bob' },
    { userId: 'c', name: 'Cléo' },
  ],
};
const totals = (points: number, exact = 0) => ({ points, exact, correct: 1, wrong: 0 });

it('classe seulement les membres, égalités partagées, 0 point sans pronostic', () => {
  const rows = groupRows(group, {
    rows: [],
    players: 3,
    totals: { b: totals(30), a: totals(30), inconnu: totals(99) },
    badges: { b: { podium: 1, best: 2 } },
  });
  expect(rows.map((r) => [r.name, r.rank, r.points, r.title])).toEqual([
    ['Ana', 1, 30, null],
    ['Bob', 1, 30, 'best'],
    ['Cléo', 3, 0, null],
  ]);
  expect(groupRows(group, null).every((r) => r.points === 0)).toBe(true);
});

it('badges du plus prestigieux au moins prestigieux, avec leur nombre', () => {
  expect(earnedBadges({ podium: 1, best: 2 }).map((b) => [b.id, b.count])).toEqual([
    ['best', 2],
    ['podium', 1],
  ]);
  expect(titleOf('best')).toBe('Meilleur pronostiqueur');
  expect(titleOf(null)).toBeNull();
});
