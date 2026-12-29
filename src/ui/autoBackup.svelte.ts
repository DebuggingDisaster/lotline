/**
 * Automatisches Backup im Browser.
 *
 * Zwei Betriebsarten:
 * - Ordner (Chromium am Desktop): Die App schreibt bei Fälligkeit selbst eine
 *   Datei in den gewählten Ordner. Der Browser merkt sich die Freigabe; nach
 *   einem Neustart des Browsers muss sie manchmal einmal bestätigt werden.
 * - Erinnerung (iPhone, Android, Firefox, Safari): Ein Ordner lässt sich dort
 *   nicht dauerhaft freigeben. Bei Fälligkeit erscheint ein Hinweis, ein Tipp
 *   speichert das Backup als Download bzw. über das Teilen-Menü.
 */
import { device, type AutoBackupConfig } from '../db/device';
import { store } from '../db';
import { liveQuery } from 'dexie';
import { autoBackupFilename, filesToDelete, isDue, summarizeAutoBackups, verifyBackupText } from '../lib/autoBackup';
import { showToast } from './dialogs.svelte';
import { backupJson } from './exporting';
import { chooseFolder as pickFolder, forgetFolder as dropFolder, listFiles, permission, writeToChosenFolder } from './folder.svelte';

export { folderSupported } from './folder.svelte';

export const autoState = $state<{
  config: AutoBackupConfig | null;
  /** Ein Backup steht an (Änderungen und Intervall verstrichen). */
  due: boolean;
  /** Der Ordner ist gewählt, aber der Browser verlangt eine Bestätigung. */
  needsPermission: boolean;
  running: boolean;
  /** Kontrolle: automatische Backups, die tatsächlich im Ordner liegen. */
  folder: { count: number; newest: string | null; newestAt: number | null } | null;
}>({ config: null, due: false, needsPermission: false, running: false, folder: null });

/**
 * Grundlage der Fälligkeit: Mit Ordner zählt nur, was tatsächlich im Ordner
 * gelandet ist (lastRunAt); ein Download verschiebt das Ordner-Backup also nicht.
 * Ohne Ordner zählt jedes Backup.
 */
function lastSafeBackup(config: AutoBackupConfig, lastBackupAt: number | null): number | null {
  return config.dir ? config.lastRunAt : lastBackupAt;
}

/** Lädt Einstellungen und Fälligkeit neu. */
export async function refreshAutoBackup(): Promise<void> {
  const [config, settings, lastChangeAt] = await Promise.all([device.autoBackup(), store.settings(), store.lastChangeAt()]);
  autoState.config = config;
  autoState.due =
    config.enabled &&
    isDue({ lastChangeAt, lastBackupAt: lastSafeBackup(config, settings.lastBackupAt), frequency: config.frequency, now: Date.now() });
  autoState.needsPermission = !!config.dir && (await permission(config.dir, false)) !== 'granted';
  autoState.folder = config.dir && !autoState.needsPermission ? await inspectFolder(config.dir).catch(() => null) : null;
}

/** Liest den Ordner und fasst die automatischen Backups zusammen (zur Kontrolle). */
async function inspectFolder(dir: FileSystemDirectoryHandle): Promise<NonNullable<typeof autoState.folder>> {
  const { count, newest } = summarizeAutoBackups(await listFiles(dir));
  const newestAt = newest ? (await (await dir.getFileHandle(newest)).getFile()).lastModified : null;
  return { count, newest, newestAt };
}

/**
 * Schreibt ein Backup in den gewählten Ordner und räumt alte automatische
 * Backups auf. `interactive` darf nur aus einem Klick heraus true sein, weil
 * der Browser die Freigabe sonst nicht erfragen kann.
 */
export async function writeToFolder(interactive: boolean): Promise<boolean> {
  const config = await device.autoBackup();
  if (!config.dir || autoState.running) return false;
  autoState.running = true;
  try {
    // Je Tag eine Datei; ein zweites automatisches Backup am selben Tag ersetzt die erste.
    const content = await backupJson();
    const written = await writeToChosenFolder(autoBackupFilename(), content, { interactive, overwrite: true });
    if (!written) {
      autoState.needsPermission = true;
      return false;
    }
    // Zurücklesen und vergleichen. Erst danach alte Backups aufräumen, damit nie
    // ein gutes Backup gelöscht wird, während das neue fehlerhaft ist.
    const readBack = await (await (await config.dir.getFileHandle(written)).getFile()).text();
    if (!verifyBackupText(content, readBack)) throw new Error('verify');
    if (config.keep > 0) {
      for (const old of filesToDelete(await listFiles(config.dir), config.keep)) await config.dir.removeEntry(old);
    }
    const now = Date.now();
    await store.markBackup(now);
    await device.updateAutoBackup({ lastRunAt: now, lastError: null });
    return true;
  } catch (e) {
    const message =
      e instanceof DOMException && e.name === 'NotFoundError'
        ? 'Der Ordner wurde nicht gefunden. Bitte neu wählen.'
        : e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Der Zugriff auf den Ordner wurde verweigert.'
          : e instanceof Error && e.message === 'verify'
            ? 'Das Backup wurde geschrieben, ließ sich aber nicht fehlerfrei zurücklesen. Bitte den Ordner prüfen.'
            : 'Das Backup konnte nicht geschrieben werden.';
    console.error(e);
    await device.updateAutoBackup({ lastError: message });
    return false;
  } finally {
    autoState.running = false;
    await refreshAutoBackup();
  }
}

/** Prüft, ob ein Backup fällig ist, und schreibt es ohne Rückfrage, wenn möglich. */
export async function runAutoBackupIfDue(): Promise<void> {
  await refreshAutoBackup();
  const c = autoState.config;
  if (!c?.enabled || !c.dir || !autoState.due || autoState.needsPermission) return;
  if (await writeToFolder(false)) showToast(`Automatisches Backup gespeichert in „${c.dirName}“.`, undefined, 4000);
}

/** Ordner wählen (nur aus einem Klick heraus aufrufen). */
export async function chooseFolder(): Promise<boolean> {
  const ok = await pickFolder();
  await refreshAutoBackup();
  return ok;
}

export async function forgetFolder(): Promise<void> {
  await dropFolder();
  await refreshAutoBackup();
}

export async function updateAutoBackupConfig(changes: Partial<Omit<AutoBackupConfig, 'key'>>): Promise<void> {
  await device.updateAutoBackup(changes);
  await refreshAutoBackup();
}

let started = false;

/** Beim Start, regelmäßig und beim Zurückkehren zur App prüfen. */
export function startAutoBackup(): void {
  if (started) return;
  started = true;
  setTimeout(() => void runAutoBackupIfDue(), 2000);
  setInterval(() => void runAutoBackupIfDue(), 30 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void runAutoBackupIfDue();
  });
  // Auch nach eigenen Änderungen prüfen (mit kurzer Pause, damit nicht jede Eingabe schreibt).
  let first = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  liveQuery(() => store.lastChangeAt()).subscribe({
    next: () => {
      if (first) {
        first = false;
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => void runAutoBackupIfDue(), 60_000);
    },
  });
}
