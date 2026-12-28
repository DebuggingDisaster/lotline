import { describe, expect, it } from 'vitest';
import type { IsoDate } from './date';
import { autoBackupFilename, filesToDelete, intervalMs, isDue, nextDueAt } from './autoBackup';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 28, 12);

describe('Fälligkeit', () => {
  it('ohne Daten nie fällig', () => {
    expect(isDue({ lastChangeAt: 0, lastBackupAt: null, frequency: 'weekly', now: NOW })).toBe(false);
  });
  it('mit Daten und ohne bisheriges Backup sofort fällig', () => {
    expect(isDue({ lastChangeAt: NOW - DAY, lastBackupAt: null, frequency: 'weekly', now: NOW })).toBe(true);
  });
  it('ohne Änderung seit dem letzten Backup nicht fällig', () => {
    expect(isDue({ lastChangeAt: NOW - 20 * DAY, lastBackupAt: NOW - 10 * DAY, frequency: 'daily', now: NOW })).toBe(false);
  });
  it('wöchentlich: fällig nach 7 Tagen, nicht nach 5', () => {
    const base = { lastChangeAt: NOW - DAY, frequency: 'weekly' as const, now: NOW };
    expect(isDue({ ...base, lastBackupAt: NOW - 7 * DAY })).toBe(true);
    expect(isDue({ ...base, lastBackupAt: NOW - 5 * DAY })).toBe(false);
    // Toleranz von einer Stunde
    expect(isDue({ ...base, lastBackupAt: NOW - 7 * DAY + 30 * 60 * 1000 })).toBe(true);
  });
  it('täglich und monatlich', () => {
    const base = { lastChangeAt: NOW - 1000, now: NOW };
    expect(isDue({ ...base, frequency: 'daily', lastBackupAt: NOW - DAY })).toBe(true);
    expect(isDue({ ...base, frequency: 'monthly', lastBackupAt: NOW - 20 * DAY })).toBe(false);
    expect(isDue({ ...base, frequency: 'monthly', lastBackupAt: NOW - 30 * DAY })).toBe(true);
    expect(intervalMs('monthly')).toBe(30 * DAY);
  });
  it('nennt den nächsten Termin', () => {
    expect(nextDueAt(null, 'weekly')).toBeNull();
    expect(nextDueAt(NOW, 'weekly')).toBe(NOW + 7 * DAY);
  });
});

describe('Dateien', () => {
  it('ein Dateiname pro Tag', () => {
    expect(autoBackupFilename('2026-12-28' as IsoDate)).toBe('lotlinie-auto-2026-12-28.json');
  });
  it('räumt nur alte automatische Backups auf', () => {
    const names = [
      'lotlinie-auto-2026-12-01.json',
      'lotlinie-auto-2026-12-08.json',
      'lotlinie-2026-12-10.json',
      'lotlinie-auto-2026-12-15.json',
      'notizen.txt',
      'lotlinie-auto-2026-11-24.json',
    ];
    expect(filesToDelete(names, 2)).toEqual(['lotlinie-auto-2026-11-24.json', 'lotlinie-auto-2026-12-01.json']);
    expect(filesToDelete(names, 10)).toEqual([]);
    expect(filesToDelete(names, 0)).toEqual([]);
  });
});
