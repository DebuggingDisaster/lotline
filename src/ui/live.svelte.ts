import { liveQuery } from 'dexie';

/**
 * Hält das Ergebnis einer Datenbankabfrage aktuell (Dexie liveQuery).
 * `deps` wird synchron gelesen, damit Svelte Änderungen daran bemerkt.
 * Nur während der Initialisierung einer Komponente aufrufen.
 */
export function live<T>(query: () => Promise<T>, deps?: () => unknown): { readonly value: T | undefined } {
  const state = $state<{ value: T | undefined }>({ value: undefined });
  $effect(() => {
    deps?.();
    const sub = liveQuery(query).subscribe({
      next: (v) => {
        state.value = v;
      },
      error: (e: unknown) => console.error(e),
    });
    return () => sub.unsubscribe();
  });
  return state;
}
