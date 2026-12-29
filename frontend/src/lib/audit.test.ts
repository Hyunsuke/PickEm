import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACTION_LABELS, auditLines } from './audit.ts';

describe('journal d’audit', () => {
  it('chaque action de l’API a un libellé', () => {
    const source = readFileSync(new URL('../../../backend/src/audit.ts', import.meta.url), 'utf8');
    const actions = [...source.matchAll(/^ {2}\| '(\w+)'/gm)].map((m) => m[1]);
    expect(actions.length).toBeGreaterThan(10);
    expect(Object.keys(ACTION_LABELS).sort()).toEqual(actions.sort());
  });

  it('résume une correction de score', () => {
    const details = {
      matchId: 'R1-1',
      before: { winnerId: 'a', scores: [2, 0] },
      after: { winnerId: 'b', scores: [1, 2] },
    };
    expect(auditLines({ details })).toEqual(['Match R1-1', '2 – 0 → 1 – 2']);
  });

  it('résume une modération', () => {
    const details = { uid: 'u1', before: 'Vilain', after: 'Correct', reason: 'Insulte' };
    expect(auditLines({ details })).toEqual(['Compte u1', 'Vilain → Correct', 'Raison : Insulte']);
  });
});
