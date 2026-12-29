import { looksLikeBackup, parseBackup } from '../lib/backup';
import { ENCRYPTED_FORMAT } from '../lib/crypto';
import { looksLikeSyncFile } from '../lib/sync';
import { looksLikeOwnCsv, parseOwnCsv } from '../lib/csv-export';
import { ImportError, type ImportData } from '../lib/import/types';

export type Detected =
  | { kind: 'data'; data: ImportData; label: string }
  | { kind: 'encrypted'; json: unknown }
  | { kind: 'csv'; text: string }
  | { kind: 'health'; file: File };

const MAX_TEXT = 100 * 1024 * 1024;

/** Erkennt das Format einer Datei anhand ihres Inhalts. */
export async function detect(file: File): Promise<Detected> {
  const head = await file.slice(0, 4096).text();
  const trimmed = head.replace(/^﻿/, '').trimStart();
  if (trimmed.startsWith('<?xml') || trimmed.startsWith('<!DOCTYPE HealthData') || trimmed.startsWith('<HealthData')) {
    return { kind: 'health', file };
  }
  if (file.size > MAX_TEXT) throw new ImportError('Die Datei ist zu groß.');
  const text = await file.text();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new ImportError('Die Datei ist beschädigt (kein gültiges JSON).');
    }
    if (isEncrypted(json)) return { kind: 'encrypted', json };
    if (looksLikeSyncFile(json)) {
      throw new ImportError(
        'Das ist eine Sync-Datei, kein Backup. Sync-Dateien bitte unter Einstellungen → Synchronisation einlesen.',
      );
    }
    if (looksLikeBackup(json)) return { kind: 'data', data: parseBackup(json), label: 'Backup' };
    throw new ImportError('Die JSON-Datei ist kein Backup dieser App.');
  }
  if (looksLikeOwnCsv(text)) return { kind: 'data', data: parseOwnCsv(text), label: 'Tabelle aus dieser App' };
  if (text.trim() === '') throw new ImportError('Die Datei ist leer.');
  return { kind: 'csv', text };
}

export function isEncrypted(json: unknown): boolean {
  return typeof json === 'object' && json !== null && (json as { format?: unknown }).format === ENCRYPTED_FORMAT;
}
