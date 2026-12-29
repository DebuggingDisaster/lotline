import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { DEFAULT_AUTO_BACKUP, DEVICE_DB_NAME, DeviceDB } from './device';
import { DB_NAME } from './db';

describe('Geräte-Datenbank', () => {
  it('ist von der Messwert-Datenbank getrennt', () => {
    expect(DEVICE_DB_NAME).toBe('lotlinie-geraet');
    expect(DEVICE_DB_NAME).not.toBe(DB_NAME);
  });

  it('Version 1: Standard ist wöchentliches Backup, ohne Ordner', async () => {
    const db = new DeviceDB(`dev-${Math.random()}`);
    expect(await db.autoBackup()).toEqual(DEFAULT_AUTO_BACKUP);
    expect(DEFAULT_AUTO_BACKUP).toMatchObject({ enabled: true, frequency: 'weekly', dir: null, exportToFolder: true });
    db.close();
  });

  it('ergänzt neue Felder bei älteren gespeicherten Einstellungen', async () => {
    const db = new DeviceDB(`dev-${Math.random()}`);
    // Stand vor Einführung von exportToFolder
    await db.config.put({ key: 'autoBackup', enabled: true, frequency: 'daily', keep: 10, dir: null, dirName: '', lastRunAt: null, lastError: null } as never);
    expect(await db.autoBackup()).toMatchObject({ frequency: 'daily', exportToFolder: true });
    db.close();
  });

  it('speichert Änderungen und behält sie nach erneutem Öffnen', async () => {
    const name = `dev-${Math.random()}`;
    const a = new DeviceDB(name);
    await a.updateAutoBackup({ frequency: 'daily', keep: 5, lastRunAt: 123 });
    a.close();
    const b = new DeviceDB(name);
    expect(await b.autoBackup()).toMatchObject({ frequency: 'daily', keep: 5, lastRunAt: 123, enabled: true });
    b.close();
  });

  it('Sync: legt Gerätekennung und Namen einmalig an und behält sie', async () => {
    const name = `dev-${Math.random()}`;
    const a = new DeviceDB(name);
    const first = await a.sync();
    expect(first.deviceId).toMatch(/^[0-9a-f]{8}$/);
    expect(first).toMatchObject({ auto: true, dir: null, seen: {}, peers: {} });
    await a.updateSync({ deviceName: 'Mein Laptop' });
    a.close();
    const b = new DeviceDB(name);
    expect(await b.sync()).toMatchObject({ deviceId: first.deviceId, deviceName: 'Mein Laptop' });
    // Backup-Einstellungen bleiben davon unberührt
    expect((await b.autoBackup()).frequency).toBe('weekly');
    b.close();
  });
});
