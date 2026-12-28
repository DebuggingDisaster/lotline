/**
 * Kalenderdaten als lokale `YYYY-MM-DD`-Zeichenketten.
 *
 * Nie über `toISOString()` oder UTC umrechnen: Kurz nach Mitternacht
 * würde der Eintrag sonst auf den Vortag rutschen.
 * Rechnungen mit Tagen laufen über eine reine Tageszahl, damit
 * Zeitumstellungen keine Rolle spielen.
 */

export type IsoDate = string & { readonly __brand: 'IsoDate' };

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

/** Lokales Kalenderdatum eines Zeitpunkts. */
export function toIsoDate(d: Date): IsoDate {
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` as IsoDate;
}

export function today(now: Date = new Date()): IsoDate {
  return toIsoDate(now);
}

/** Prüft Form und Gültigkeit (keine 31. Februar). */
export function isIsoDate(s: string): s is IsoDate {
  const m = ISO_DATE.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1) return false;
  return d <= daysInMonth(y, mo);
}

export function parseIsoDate(s: string): IsoDate {
  if (!isIsoDate(s)) throw new RangeError(`Ungültiges Datum: ${s}`);
  return s;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Fortlaufende Tageszahl (Tage seit 1970-01-01).
 * Rein kalendarisch, unabhängig von Zeitzone und Zeitumstellung.
 */
export function dayNumber(date: IsoDate): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function fromDayNumber(n: number): IsoDate {
  const d = new Date(n * 86_400_000);
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` as IsoDate;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromDayNumber(dayNumber(date) + days);
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return dayNumber(to) - dayNumber(from);
}

/** Wochentag nach ISO: Montag = 1 … Sonntag = 7. */
export function isoWeekday(date: IsoDate): number {
  // 1970-01-01 war ein Donnerstag (4).
  return ((((dayNumber(date) + 3) % 7) + 7) % 7) + 1;
}

/** Montag der Woche, in der `date` liegt. */
export function startOfWeek(date: IsoDate): IsoDate {
  return addDays(date, 1 - isoWeekday(date));
}

/** Lokale Mitternacht als Date, z. B. für Diagramm-Achsen. */
export function toLocalDate(date: IsoDate): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

const dateFormat = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const longDateFormat = new Intl.DateTimeFormat('de-DE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const mediumDateFormat = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** Mo., 28. Dez. 2026 */
export function formatMediumDate(date: IsoDate): string {
  return mediumDateFormat.format(toLocalDate(date));
}

/** 28.12.2026 */
export function formatDate(date: IsoDate): string {
  return dateFormat.format(toLocalDate(date));
}

/** Montag, 28. Dezember 2026 */
export function formatLongDate(date: IsoDate): string {
  return longDateFormat.format(toLocalDate(date));
}
