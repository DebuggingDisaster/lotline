import { APP } from '../../app.config';
import { store } from '../db';
import { buildBackup } from '../lib/backup';
import { buildCsv } from '../lib/csv-export';
import { today } from '../lib/date';
import { saveFile } from './files';

export function exportFilename(kind: 'json' | 'encrypted' | 'csv'): string {
  const base = `${APP.id}-${today()}`;
  return kind === 'json' ? `${base}.json` : kind === 'csv' ? `${base}.csv` : `${base}.verschluesselt.json`;
}

export async function backupJson(): Promise<string> {
  return JSON.stringify(buildBackup(await store.snapshot()), null, 2);
}

export async function exportJson(): Promise<boolean> {
  const ok = await saveFile(await backupJson(), exportFilename('json'), 'application/json');
  if (ok) await store.markBackup();
  return ok;
}

export async function exportCsv(): Promise<boolean> {
  const s = await store.snapshot();
  return saveFile(buildCsv(s.metrics, s.entries, s.days, s.tags), exportFilename('csv'), 'text/csv;charset=utf-8');
}
