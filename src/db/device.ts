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

/** Bekanntes anderes Gerät, aus dessen Sync-Datei zuletzt gelesen wurde. */
export interface SyncPeer {
  name: string;
  /** Zeitpunkt, zu dem das andere Gerät seine Datei geschrieben hat (ISO). */
  writtenAt: string;
  /** Zeitpunkt des Einlesens (ms). */
  readAt: number;
}

export interface SyncConfig {
  key: 'sync';
  /** Zufällige Kennung dieses Geräts; Teil des Dateinamens. */
  deviceId: string;
  deviceName: string;
  /** Sync-Ordner (nur Chromium am Desktop), getrennt vom Backup-Ordner. */
  dir: FileSystemDirectoryHandle | null;
  dirName: string;
  /** Automatisch abgleichen, solange die App offen ist. */
  auto: boolean;
  lastSyncAt: number | null;
  lastError: string | null;
  /** Prüfsumme des zuletzt geschriebenen Stands, um unnötiges Schreiben zu vermeiden. */
  lastWrittenHash: string;
  /** Dateiname → lastModified der zuletzt eingelesenen Fassung. */
  seen: Record<string, number>;
  peers: Record<string, SyncPeer>;
}

function defaultDeviceName(): string {
  if (typeof matchMedia === 'undefined') return 'Gerät';
  return matchMedia('(pointer: coarse)').matches ? 'Handy' : 'Laptop';
}

function newDeviceId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');
}

export class DeviceDB extends Dexie {
  config!: EntityTable<AutoBackupConfig | SyncConfig, 'key'>;

  constructor(name = DEVICE_DB_NAME) {
    super(name);
    // Version 1. Neue Versionen nur anhängen und mit Test absichern (siehe device.test.ts).
    this.version(1).stores({ config: 'key' });
  }

  async autoBackup(): Promise<AutoBackupConfig> {
    return { ...DEFAULT_AUTO_BACKUP, ...(((await this.config.get('autoBackup')) as AutoBackupConfig | undefined) ?? {}) };
  }

  /**
   * Nur lesen (z. B. in Live-Abfragen, die nicht schreiben dürfen).
   * undefined, solange sync() noch nie aufgerufen wurde.
   */
  async syncIfExists(): Promise<SyncConfig | undefined> {
    return (await this.config.get('sync')) as SyncConfig | undefined;
  }

  /** Sync-Einstellungen; Kennung und Name werden beim ersten Aufruf angelegt. */
  async sync(): Promise<SyncConfig> {
    return this.transaction('rw', this.config, async () => {
      const stored = (await this.config.get('sync')) as SyncConfig | undefined;
      if (stored) return { ...stored };
      const fresh: SyncConfig = {
        key: 'sync',
        deviceId: newDeviceId(),
        deviceName: defaultDeviceName(),
        dir: null,
        dirName: '',
        auto: true,
        lastSyncAt: null,
        lastError: null,
        lastWrittenHash: '',
        seen: {},
        peers: {},
      };
      await this.config.put(fresh);
      return { ...fresh };
    });
  }

  async updateSync(changes: Partial<Omit<SyncConfig, 'key' | 'deviceId'>>): Promise<SyncConfig> {
    return this.transaction('rw', this.config, async () => {
      const next = { ...(await this.sync()), ...changes, key: 'sync' as const };
      await this.config.put(next);
      return next;
    });
  }

  async updateAutoBackup(changes: Partial<Omit<AutoBackupConfig, 'key'>>): Promise<AutoBackupConfig> {
    return this.transaction('rw', this.config, async () => {
      const next: AutoBackupConfig = { ...(await this.autoBackup()), ...changes, key: 'autoBackup' };
      await this.config.put(next);
      return next;
    });
  }
}

export const device = new DeviceDB();
