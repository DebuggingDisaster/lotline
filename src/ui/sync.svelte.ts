/**
 * Synchronisation im Browser.
 *
 * Mit Sync-Ordner (Chromium am Desktop, z. B. ein Nextcloud-Ordner):
 *   Solange die App offen ist, liest sie neue Sync-Dateien anderer Geräte aus dem
 *   Ordner, führt sie zusammen und schreibt danach ihre eigene Datei. Nach eigenen
 *   Änderungen wird die eigene Datei nach kurzer Pause aktualisiert.
 * Ohne Ordner (Handy, andere Browser):
 *   "Datei eines anderen Geräts einlesen" (Dateiauswahl, z. B. aus Nextcloud) und
 *   "Eigene Sync-Datei speichern" (Teilen-Menü bzw. Download).
 *
 * Sicherung: Würde ein Abgleich mehr als DELETE_CONFIRM Einträge löschen, wird er
 * nicht automatisch angewendet, sondern erst nach Rückfrage.
 */
import { liveQuery } from 'dexie';
import { store } from '../db';
import { device, type SyncConfig } from '../db/device';
import { formatDate, toIsoDate } from '../lib/date';
import { ImportError } from '../lib/import/types';
import {
  buildSyncFile,
  describeCounts,
  isSyncFilename,
  mergeSync,
  parseSyncFile,
  stateHash,
  syncFilename,
  type MergeResult,
  type ParsedSyncFile,
} from '../lib/sync';
import { confirmDialog, showToast } from './dialogs.svelte';
import { shareOrSave } from './files';
import { listFiles, permission, writeToFolder } from './folder.svelte';

export const DELETE_CONFIRM = 10;

export const syncUi = $state<{
  running: boolean;
  needsPermission: boolean;
  /** Abgleich, der wegen vieler Löschungen auf Bestätigung wartet. */
  pending: { file: string; device: string; counts: MergeResult['counts'] } | null;
}>({ running: false, needsPermission: false, pending: null });

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? 'unbekannt' : `${formatDate(toIsoDate(d))}, ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
}

async function confirmMerge(p: ParsedSyncFile, r: MergeResult, always: boolean): Promise<boolean> {
  const many = r.counts.deleted > DELETE_CONFIRM;
  if (!always && !many) return true;
  return confirmDialog({
    title: many ? 'Viele Löschungen – bitte prüfen' : 'Daten übernehmen?',
    message: `Stand von „${p.deviceName}“ (${when(p.writtenAt)}): ${describeCounts(r.counts)}.${
      many ? ' Auf dem anderen Gerät wurde viel gelöscht. Vorher ein Backup zu erstellen ist eine gute Idee.' : ''
    }`,
    confirmLabel: 'Übernehmen',
    danger: many,
  });
}

function peerUpdate(cfg: SyncConfig, p: ParsedSyncFile): SyncConfig['peers'] {
  return { ...cfg.peers, [p.deviceId]: { name: p.deviceName, writtenAt: p.writtenAt, readAt: Date.now() } };
}

/** Schreibt die eigene Sync-Datei in den Sync-Ordner, wenn sich der Stand geändert hat. */
async function writeOwn(cfg: SyncConfig, interactive: boolean): Promise<void> {
  if (!cfg.dir) return;
  const state = await store.syncState();
  const hash = stateHash(state);
  const name = syncFilename({ id: cfg.deviceId, name: cfg.deviceName });
  const names = await listFiles(cfg.dir);
  if (hash === cfg.lastWrittenHash && names.includes(name)) return;
  const file = buildSyncFile(state, { id: cfg.deviceId, name: cfg.deviceName });
  const written = await writeToFolder(cfg.dir, name, JSON.stringify(file), { interactive, overwrite: true });
  if (!written) {
    syncUi.needsPermission = true;
    return;
  }
  // Nach Umbenennen des Geräts die alte eigene Datei entfernen.
  for (const old of names) if (old !== name && isSyncFilename(old) && old.endsWith(`-${cfg.deviceId}.json`)) await cfg.dir.removeEntry(old);
  await device.updateSync({ lastWrittenHash: hash });
}

/**
 * Abgleich mit dem Sync-Ordner: andere Dateien einlesen, dann eigene schreiben.
 * `interactive` nur aus einem Klick heraus (Freigabe erfragen, Löschungen bestätigen).
 */
export async function syncWithFolder(interactive: boolean): Promise<void> {
  if (syncUi.running) return;
  let cfg = await device.sync();
  if (!cfg.dir) return;
  syncUi.running = true;
  try {
    if ((await permission(cfg.dir, interactive)) !== 'granted') {
      syncUi.needsPermission = true;
      return;
    }
    syncUi.needsPermission = false;
    const own = syncFilename({ id: cfg.deviceId, name: cfg.deviceName });
    const seen = { ...cfg.seen };
    let peers = cfg.peers;
    const summary: string[] = [];
    let unreadable = 0;
    for (const name of (await listFiles(cfg.dir)).sort()) {
      if (!isSyncFilename(name) || name === own) continue;
      const file = await (await cfg.dir.getFileHandle(name)).getFile();
      if (seen[name] === file.lastModified) continue;
      let parsed: ParsedSyncFile;
      try {
        parsed = parseSyncFile(JSON.parse(await file.text()));
      } catch {
        // z. B. eine Datei, die Nextcloud gerade noch überträgt: später erneut versuchen.
        unreadable += 1;
        continue;
      }
      if (parsed.deviceId === cfg.deviceId) {
        seen[name] = file.lastModified;
        continue;
      }
      const result = mergeSync(await store.syncState(), parsed.state);
      if (result.counts.deleted > DELETE_CONFIRM && !interactive) {
        syncUi.pending = { file: name, device: parsed.deviceName, counts: result.counts };
        continue;
      }
      if (!(await confirmMerge(parsed, result, false))) continue;
      await store.applyMerge(result);
      if (syncUi.pending?.file === name) syncUi.pending = null;
      seen[name] = file.lastModified;
      peers = peerUpdate({ ...cfg, peers }, parsed);
      const total = result.counts.added + result.counts.updated + result.counts.deleted;
      if (total) summary.push(`„${parsed.deviceName}“: ${describeCounts(result.counts)}`);
    }
    cfg = await device.updateSync({ seen, peers });
    await writeOwn(cfg, interactive);
    await device.updateSync({
      lastSyncAt: Date.now(),
      lastError: unreadable ? `${unreadable} Sync-Datei(en) waren nicht lesbar und werden später erneut versucht.` : null,
    });
    if (summary.length) showToast(`Abgeglichen mit ${summary.join('; ')}.`, undefined, 6000);
    else if (interactive) showToast('Abgleich fertig: keine neuen Änderungen.', undefined, 3000);
  } catch (e) {
    console.error(e);
    const message =
      e instanceof DOMException && e.name === 'NotFoundError'
        ? 'Der Sync-Ordner wurde nicht gefunden. Bitte neu wählen.'
        : 'Der Abgleich ist fehlgeschlagen.';
    await device.updateSync({ lastError: message });
  } finally {
    syncUi.running = false;
  }
}

/** Ohne Sync-Ordner: Sync-Dateien anderer Geräte auswählen und nach Rückfrage übernehmen. */
export async function importSyncFiles(files: File[]): Promise<void> {
  let cfg = await device.sync();
  for (const file of files) {
    let parsed: ParsedSyncFile;
    try {
      parsed = parseSyncFile(JSON.parse(await file.text()));
    } catch (e) {
      showToast(`„${file.name}“: ${e instanceof ImportError ? e.message : 'keine lesbare Sync-Datei.'}`, undefined, 6000);
      continue;
    }
    if (parsed.deviceId === cfg.deviceId) {
      showToast(`„${file.name}“ ist die eigene Sync-Datei dieses Geräts.`, undefined, 5000);
      continue;
    }
    const result = mergeSync(await store.syncState(), parsed.state);
    if (!(await confirmMerge(parsed, result, true))) continue;
    await store.applyMerge(result);
    cfg = await device.updateSync({ peers: peerUpdate(cfg, parsed), lastSyncAt: Date.now(), lastError: null });
    showToast(`Übernommen von „${parsed.deviceName}“: ${describeCounts(result.counts)}.`, undefined, 5000);
  }
}

/** Ohne Sync-Ordner: eigene Sync-Datei über das Teilen-Menü bzw. als Download speichern. */
export async function shareOwnSyncFile(): Promise<boolean> {
  const cfg = await device.sync();
  const file = buildSyncFile(await store.syncState(), { id: cfg.deviceId, name: cfg.deviceName });
  const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
  return shareOrSave(blob, syncFilename({ id: cfg.deviceId, name: cfg.deviceName }), 'application/json');
}

let started = false;
let writeTimer: ReturnType<typeof setTimeout> | undefined;

/** Automatischer Abgleich: beim Start, alle 5 Minuten, beim Zurückkehren und nach eigenen Änderungen. */
export function startSync(): void {
  if (started) return;
  started = true;
  // Gerätekennung beim Start anlegen (außerhalb von Live-Abfragen).
  void device.sync();
  const auto = async () => {
    const cfg = await device.sync();
    if (cfg.auto && cfg.dir) await syncWithFolder(false);
  };
  setTimeout(() => void auto(), 3000);
  setInterval(() => void auto(), 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void auto();
  });
  // Nach eigenen Änderungen die eigene Datei nach kurzer Pause aktualisieren.
  let first = true;
  // Beobachtet den gesamten Stand (auch Löschungen, Tags, Ziele) über seine Prüfsumme.
  liveQuery(async () => stateHash(await store.syncState())).subscribe({
    next: () => {
      if (first) {
        first = false;
        return;
      }
      clearTimeout(writeTimer);
      writeTimer = setTimeout(() => void auto(), 5000);
    },
  });
}
