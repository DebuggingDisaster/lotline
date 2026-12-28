/** Kalenderdatei (iCalendar, RFC 5545) für eine wiederkehrende Erinnerung. */
import { APP } from '../../app.config';
import { addDays, isoWeekday, type IsoDate } from './date';

export interface ReminderOptions {
  frequency: 'daily' | 'weekly';
  /** ISO-Wochentag 1 = Montag … 7 = Sonntag (nur wöchentlich). */
  weekday: number;
  /** HH:MM, lokale Zeit. */
  time: string;
}

const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
export const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

/** Stabile UID: Ein erneuter Import ersetzt in vielen Kalendern den alten Termin. */
export const REMINDER_UID = `erinnerung@${APP.id}.app`;
export const REMINDER_TITLE = 'Messen und eintragen';

export function reminderFilename(): string {
  return `${APP.id}-erinnerung.ics`;
}

/** Erster Termin ab jetzt (heute, falls die Uhrzeit noch nicht vorbei ist). */
export function firstOccurrence(opts: ReminderOptions, today: IsoDate, nowMinutes: number): IsoDate {
  const [h, m] = opts.time.split(':').map(Number) as [number, number];
  const passed = h * 60 + m <= nowMinutes;
  if (opts.frequency === 'daily') return passed ? addDays(today, 1) : today;
  let diff = (opts.weekday - isoWeekday(today) + 7) % 7;
  if (diff === 0 && passed) diff = 7;
  return addDays(today, diff);
}

function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Zeilen über 75 Oktette falten (RFC 5545, 3.1). */
export function fold(line: string): string {
  const bytes = new TextEncoder();
  if (bytes.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = '';
  for (const ch of line) {
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes.encode(cur + ch).length > limit) {
      parts.push(cur);
      cur = ch;
    } else cur += ch;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

function utcStamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export function buildIcs(opts: ReminderOptions, today: IsoDate, now: Date): string {
  if (!/^\d{2}:\d{2}$/.test(opts.time)) throw new RangeError('Ungültige Uhrzeit');
  const start = firstOccurrence(opts, today, now.getHours() * 60 + now.getMinutes());
  // Ohne Zeitzone ("floating"): Der Termin gilt zur angegebenen Ortszeit des Geräts.
  const dtstart = `${start.replace(/-/g, '')}T${opts.time.replace(':', '')}00`;
  const rrule = opts.frequency === 'daily' ? 'FREQ=DAILY' : `FREQ=WEEKLY;BYDAY=${BYDAY[opts.weekday - 1]}`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${APP.name}//Erinnerung//DE`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${REMINDER_UID}`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART:${dtstart}`,
    'DURATION:PT5M',
    `RRULE:${rrule}`,
    `SUMMARY:${escapeText(REMINDER_TITLE)}`,
    `DESCRIPTION:${escapeText(`Erinnerung aus ${APP.name}. Ändern oder löschen lässt sich der Termin hier im Kalender.`)}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(REMINDER_TITLE)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}
