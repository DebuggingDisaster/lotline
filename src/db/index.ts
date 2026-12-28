import { LotlinieDB } from './db';
import { Store } from './store';

export const db = new LotlinieDB();
export const store = new Store(db);
export { ValidationError } from './store';
export type { DayRecord, DaySnapshot } from './store';
