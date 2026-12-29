/**
 * Regeln für das automatische Backup, unabhängig von Browser und Oberfläche.
 *
 * Ein Backup ist fällig, wenn sich seit dem letzten Backup (automatisch oder
 * manuell) etwas geändert hat und das gewählte Intervall verstrichen ist.
 * Ohne Änderungen wird nichts geschrieben, damit keine identischen Dateien entstehen.
 */
import { APP } from '../../app.config';
import { today, type IsoDate } from './date';

export type BackupFrequency = 'daily' | 'weekly' | 'monthly';

export const FREQUENCIES: { value: BackupFrequency; label: string; days: number }[] = [
  { value: 'daily', label: 'Täglich', days: 1 },
  { value: 'weekly', label: 'Wöchentlich', days: 7 },
  { value: 'monthly', label: 'Monatlich', days: 30 },
];

/** Wie viele automatische Backups im Ordner bleiben; 0 = alle behalten. */
export const KEEP_OPTIONS = [5, 10, 20, 0] as const;

const DAY_MS = 86_400_000;

export function intervalMs(frequency: BackupFrequency): number {
  return (FREQUENCIES.find((f) => f.value === frequency)?.days ?? 7) * DAY_MS;
}

export interface DueInput {
  /** Jüngste Änderung an Werten oder Tagen (ms), 0 wenn keine Daten. */
  lastChangeAt: number;
  /** Letztes Backup gleich welcher Art (ms) oder null. */
  lastBackupAt: number | null;
  frequency: BackupFrequency;
  now: number;
}

export function isDue({ lastChangeAt, lastBackupAt, frequency, now }: DueInput): boolean {
  if (lastChangeAt === 0) return false;
  if (lastBackupAt === null) return true;
  if (lastChangeAt <= lastBackupAt) return false;
  // Kleine Toleranz, damit "wöchentlich" nicht an ein paar Minuten scheitert.
  return now - lastBackupAt >= intervalMs(frequency) - 60 * 60 * 1000;
}

/** Nächster Termin (ms) für die Anzeige; null, wenn ohne Änderungen nichts ansteht. */
export function nextDueAt(lastBackupAt: number | null, frequency: BackupFrequency): number | null {
  return lastBackupAt === null ? null : lastBackupAt + intervalMs(frequency);
}

const AUTO_FILE = new RegExp(`^${APP.id}-auto-(\\d{4}-\\d{2}-\\d{2})\\.json$`);

/** Dateiname eines automatischen Backups; je Tag eine Datei. */
export function autoBackupFilename(date: IsoDate = today()): string {
  return `${APP.id}-auto-${date}.json`;
}

/**
 * Welche automatischen Backups beim Aufräumen gelöscht werden: die ältesten,
 * sobald mehr als `keep` vorhanden sind. Andere Dateien im Ordner werden nie angefasst.
 */
export function filesToDelete(names: readonly string[], keep: number): string[] {
  if (keep <= 0) return [];
  const auto = names.filter((n) => AUTO_FILE.test(n)).sort();
  return auto.slice(0, Math.max(0, auto.length - keep));
}

/**
 * Prüft, ob eine geschriebene Backup-Datei vollständig und lesbar ist:
 * Der zurückgelesene Inhalt muss exakt dem geschriebenen entsprechen und
 * ein Backup dieser App sein.
 */
export function verifyBackupText(written: string, readBack: string): boolean {
  if (readBack !== written) return false;
  try {
    const json = JSON.parse(readBack) as { app?: unknown; schemaVersion?: unknown; data?: unknown };
    return json.app === APP.id && typeof json.schemaVersion === 'number' && typeof json.data === 'object' && json.data !== null;
  } catch {
    return false;
  }
}

/** Automatische Backups im Ordner: Anzahl und neuestes (nach Dateiname). */
export function summarizeAutoBackups(names: readonly string[]): { count: number; newest: string | null } {
  const auto = names.filter((n) => AUTO_FILE.test(n)).sort();
  return { count: auto.length, newest: auto.at(-1) ?? null };
}
