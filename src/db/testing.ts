import 'fake-indexeddb/auto';
import { LotlinieDB } from './db';
import { Store } from './store';

let n = 0;

/** Frische, leere Testdatenbank (fake-indexeddb). */
export function freshStore(): Store {
  n += 1;
  return new Store(new LotlinieDB(`test-${n}-${Math.random()}`));
}
