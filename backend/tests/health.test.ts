import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

// Firebase est simulé : les tests passent sans connexion ni identifiants.
const collection = vi.fn();
vi.mock('../src/firebase.js', () => ({ db: { collection }, auth: {} }));

const { app } = await import('../src/app.js');

describe('GET /health', () => {
  it('répond ok sans toucher à Firestore (route publique, quota)', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(collection).not.toHaveBeenCalled();
  });

  it('pose les en-têtes de sécurité', async () => {
    const res = await request(app).get('/health');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
