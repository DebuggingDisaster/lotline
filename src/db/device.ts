/**
 * Gerätebezogene Einstellungen, getrennt von den Messdaten.
 *
 * Hier liegt z. B. die Freigabe für den Backup-Ordner. Sie gilt nur auf diesem
 * Gerät, gehört nicht in Exporte und bleibt bei "Alle Daten löschen" erhalten.
 * Eigene Datenbank, damit die Messwert-Datenbank dafür nicht migriert werden muss.
 */
import Dexie, { type EntityTable } from 'dexie';
import { APP } from '../../app.config';
import type { BackupFrequency } from '../lib/autoBackup';

export const DEVICE_DB_NAME = `${APP.id}-geraet`;

export interface AutoBackupConfig {
  key: 'autoBackup';
  enabled: boolean;
  frequency: BackupFrequency;
  /** Anzahl automatischer Backups, die im Ordner bleiben; 0 = alle. */
  keep: number;
  /**
   * Speicherort für Backups und Exporte (nur Chromium am Desktop); null = Download
   * bzw. Teilen-Menü. Der Browser gibt nur den Ordnernamen preis, nicht den Pfad.
   */
  dir: FileSystemDirectoryHandle | null;
  dirName: string;
  /** Manuelle Exporte (JSON, CSV, Bericht …) ebenfalls direkt in den Ordner schreiben. */
  exportToFolder: boolean;
  /** Letzter erfolgreicher automatischer Lauf (ms). */
  lastRunAt: number | null;
  lastError: string | null;
}

export const DEFAULT_AUTO_BACKUP: AutoBackupConfig = {
  key: 'autoBackup',
  enabled: true,
  frequency: 'weekly',
  keep: 10,
  dir: null,
  dirName: '',
  exportToFolder: true,
  lastRunAt: null,
  lastError: null,
};

export class DeviceDB extends Dexie {
  config!: EntityTable<AutoBackupConfig, 'key'>;

  constructor(name = DEVICE_DB_NAME) {
    super(name);
    // Version 1. Neue Versionen nur anhängen und mit Test absichern (siehe device.test.ts).
    this.version(1).stores({ config: 'key' });
  }

  async autoBackup(): Promise<AutoBackupConfig> {
    return { ...DEFAULT_AUTO_BACKUP, ...((await this.config.get('autoBackup')) ?? {}) };
  }

  /**
   * Entfernt Einstellungen der wieder entfernten Synchronisation (Eintrag "sync",
   * enthielt u. a. eine Ordner-Freigabe). Harmlos, wenn es ihn nicht gibt.
   */
  async removeLegacySync(): Promise<void> {
    await (this.config as unknown as Dexie.Table<{ key: string }, string>).delete('sync');
  }

  async updateAutoBackup(changes: Partial<Omit<AutoBackupConfig, 'key'>>): Promise<AutoBackupConfig> {
    return this.transaction('rw', this.config, async () => {
      const next = { ...(await this.autoBackup()), ...changes, key: 'autoBackup' as const };
      await this.config.put(next);
      return next;
    });
  }
}

export const device = new DeviceDB();
