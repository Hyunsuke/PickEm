import { app, as } from './helpers/api.js';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { MAX_REQUESTS, secondsToWait } from '../src/security.js';

describe('limite de requêtes par compte', () => {
  it('bloque au-delà de la limite, puis laisse repasser à la fenêtre suivante', () => {
    for (let i = 0; i < MAX_REQUESTS; i++) expect(secondsToWait('bavard', 1_000)).toBe(0);
    expect(secondsToWait('bavard', 31_000)).toBe(30);
    expect(secondsToWait('bavard', 61_000)).toBe(0);
  });

  it('un compte bloqué ne gêne pas les autres', () => {
    for (let i = 0; i <= MAX_REQUESTS; i++) secondsToWait('robot', 1_000);
    expect(secondsToWait('robot', 1_000)).toBeGreaterThan(0);
    expect(secondsToWait('voisin', 1_000)).toBe(0);
  });

  it('l’API répond 429 avec le délai ; un admin n’est pas limité', async () => {
    for (let i = 0; i < MAX_REQUESTS; i++) {
      secondsToWait('u-429');
      secondsToWait('admin');
    }
    const res = await request(app).get('/me').set(as('u-429'));
    expect(res.status).toBe(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect(res.body.error).toMatch(/Trop de requêtes/);

    expect((await request(app).get('/me').set(as('admin'))).status).not.toBe(429);
  });
});
