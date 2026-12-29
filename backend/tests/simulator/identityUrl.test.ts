import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/firebase.js', () => ({ auth: {} }));
const { identityUrl } = await import('../../src/simulator/accounts.js');

describe('identityUrl', () => {
  it('utilise l’émulateur local s’il est configuré, sinon Firebase', () => {
    expect(identityUrl('127.0.0.1:9099')).toBe(
      'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1',
    );
    expect(identityUrl('')).toBe('https://identitytoolkit.googleapis.com/v1');
  });
});
