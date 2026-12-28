import { registerSW } from 'virtual:pwa-register';

/** Zustand des Service Workers: Eine neue Version wartet, bis der Nutzer sie aktiviert. */
export const pwaState = $state({ needRefresh: false, offlineReady: false });

let update: ((reload?: boolean) => Promise<void>) | undefined;

export function initPwa(): void {
  if (!('serviceWorker' in navigator)) return;
  update = registerSW({
    immediate: true,
    onNeedRefresh() {
      pwaState.needRefresh = true;
    },
    onOfflineReady() {
      pwaState.offlineReady = true;
    },
    onRegisteredSW(_url, registration) {
      // Gelegentlich nach Updates schauen, solange die App offen ist.
      if (registration) setInterval(() => void registration.update(), 60 * 60 * 1000);
    },
  });
}

export async function applyUpdate(): Promise<void> {
  await update?.(true);
}
