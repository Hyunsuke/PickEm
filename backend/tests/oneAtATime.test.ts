import { describe, expect, it } from 'vitest';
import { oneAtATime } from '../src/oneAtATime.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('oneAtATime', () => {
  it('même clé : les tâches s’exécutent l’une après l’autre', async () => {
    const log: string[] = [];
    const task = (name: string, ms: number) => async () => {
      log.push(`début ${name}`);
      await sleep(ms);
      log.push(`fin ${name}`);
    };
    await Promise.all([oneAtATime('t1', task('A', 20)), oneAtATime('t1', task('B', 1))]);
    expect(log).toEqual(['début A', 'fin A', 'début B', 'fin B']);
  });

  it('clés différentes : les tâches restent en parallèle', async () => {
    const log: string[] = [];
    const task = (name: string, ms: number) => async () => {
      log.push(`début ${name}`);
      await sleep(ms);
      log.push(`fin ${name}`);
    };
    await Promise.all([oneAtATime('t1', task('A', 20)), oneAtATime('t2', task('B', 1))]);
    expect(log).toEqual(['début A', 'début B', 'fin B', 'fin A']);
  });

  it('une tâche en échec ne bloque pas la suivante', async () => {
    const failed = oneAtATime('t3', async () => {
      throw new Error('panne');
    });
    const next = oneAtATime('t3', async () => 'ok');
    await expect(failed).rejects.toThrow('panne');
    await expect(next).resolves.toBe('ok');
  });
});
