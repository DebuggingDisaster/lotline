import { describe, expect, it } from 'vitest';
import { uniqueName } from './filename';

describe('uniqueName', () => {
  it('lässt freie Namen unverändert', () => {
    expect(uniqueName('lotlinie-2026-12-29.json', new Set())).toBe('lotlinie-2026-12-29.json');
  });
  it('hängt eine Nummer an, statt zu überschreiben', () => {
    const existing = new Set(['lotlinie-2026-12-29.json', 'lotlinie-2026-12-29 (2).json']);
    expect(uniqueName('lotlinie-2026-12-29.json', existing)).toBe('lotlinie-2026-12-29 (3).json');
  });
  it('hält mehrteilige Endungen zusammen', () => {
    const existing = new Set(['lotlinie-2026-12-29.verschluesselt.json']);
    expect(uniqueName('lotlinie-2026-12-29.verschluesselt.json', existing)).toBe('lotlinie-2026-12-29 (2).verschluesselt.json');
  });
  it('kommt ohne Endung aus', () => {
    expect(uniqueName('notiz', new Set(['notiz']))).toBe('notiz (2)');
  });
});
