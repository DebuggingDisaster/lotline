/** Dauerhaften Speicher anfragen, damit der Browser die Daten nicht bei Platzmangel löscht. */
export const persistState = $state<{ persisted: boolean | null }>({ persisted: null });

export async function checkPersist(): Promise<void> {
  if (!navigator.storage?.persisted) return;
  persistState.persisted = await navigator.storage.persisted();
}

export async function requestPersist(): Promise<void> {
  if (!navigator.storage?.persist) return;
  persistState.persisted = await navigator.storage.persist();
}

let asked = false;

/** Nach dem Speichern einmal pro Sitzung anfragen, falls noch nicht gewährt. */
export function requestPersistOnce(): void {
  if (asked || persistState.persisted !== false) return;
  asked = true;
  void requestPersist();
}
