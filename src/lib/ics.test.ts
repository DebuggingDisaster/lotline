import { describe, expect, it } from 'vitest';
import type { IsoDate } from './date';
import { buildIcs, firstOccurrence, fold, REMINDER_UID } from './ics';

const MON = '2026-12-28' as IsoDate;

describe('Kalendererinnerung', () => {
  it('täglich zur lokalen Zeit, mit Alarm und stabiler UID', () => {
    const ics = buildIcs({ frequency: 'daily', weekday: 1, time: '07:30' }, MON, new Date(2026, 11, 28, 6, 0));
    const lines = ics.split('\r\n');
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(lines).toContain('DTSTART:20261228T073000');
    expect(lines).toContain('RRULE:FREQ=DAILY');
    expect(lines).toContain(`UID:${REMINDER_UID}`);
    expect(lines).toContain('BEGIN:VALARM');
    expect(lines).toContain('TRIGGER:PT0M');
    expect(lines).toContain('SUMMARY:Messen und eintragen');
    expect(ics).not.toMatch(/DTSTART[^\r]*Z/);
    expect(ics).not.toMatch(/\d+,\d+ ?kg/);
  });

  it('wöchentlich am gewählten Wochentag', () => {
    const ics = buildIcs({ frequency: 'weekly', weekday: 6, time: '09:00' }, MON, new Date(2026, 11, 28, 12, 0));
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=SA');
    expect(ics).toContain('DTSTART:20270102T090000');
  });

  it('beginnt morgen bzw. nächste Woche, wenn die Uhrzeit heute vorbei ist', () => {
    expect(firstOccurrence({ frequency: 'daily', weekday: 1, time: '07:30' }, MON, 8 * 60)).toBe('2026-12-29');
    expect(firstOccurrence({ frequency: 'weekly', weekday: 1, time: '07:30' }, MON, 8 * 60)).toBe('2027-01-04');
    expect(firstOccurrence({ frequency: 'weekly', weekday: 1, time: '07:30' }, MON, 7 * 60)).toBe('2026-12-28');
  });

  it('faltet lange Zeilen nach 75 Oktetten', () => {
    const long = `DESCRIPTION:${'ä'.repeat(60)}`;
    const folded = fold(long);
    for (const part of folded.split('\r\n')) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, '')).toBe(long);
  });
});
