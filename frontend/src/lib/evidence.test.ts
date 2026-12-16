import { describe, expect, it } from 'vitest';
import { evidenceError, formatSize } from './evidence';

describe('evidenceError', () => {
  it('accepte une image ou un PDF de 500 Ko au plus', () => {
    expect(evidenceError({ type: 'image/png', size: 1000 })).toBe('');
    expect(evidenceError({ type: 'application/pdf', size: 500 * 1024 })).toBe('');
  });

  it('refuse un autre format, avec la correction à faire', () => {
    expect(evidenceError({ type: 'image/svg+xml', size: 1000 })).toContain('PNG, JPEG ou WebP');
  });

  it('refuse un fichier vide ou trop lourd', () => {
    expect(evidenceError({ type: 'image/png', size: 0 })).toContain('vide');
    expect(evidenceError({ type: 'image/png', size: 600 * 1024 })).toContain('600 Ko');
  });
});

describe('formatSize', () => {
  it('affiche la taille en Ko', () => {
    expect(formatSize(120 * 1024)).toBe('120 Ko');
    expect(formatSize(10)).toBe('1 Ko');
  });
});
