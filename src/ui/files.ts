/** Dateien speichern und lesen, mit Ersatzweg für iOS. */

export function isIos(): boolean {
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  return matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

/**
 * Speichert eine Datei. In der installierten App auf iOS funktionieren
 * Downloads nicht zuverlässig; dort wird das Teilen-Menü geöffnet.
 * Liefert false, wenn der Nutzer das Teilen abgebrochen hat.
 */
export async function saveFile(content: string | Blob, filename: string, type: string): Promise<boolean> {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  if (isIos() && isStandalone()) {
    const file = new File([blob], filename, { type });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return true;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return false;
        throw e;
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/**
 * Teilt eine Datei über das Teilen-Menü, wo es sinnvoll ist (Handy, Tablet),
 * sonst wird sie heruntergeladen. Liefert false, wenn das Teilen abgebrochen wurde.
 */
export async function shareOrSave(blob: Blob, filename: string, type: string): Promise<boolean> {
  const file = new File([blob], filename, { type });
  const touch = matchMedia('(pointer: coarse)').matches || isIos();
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false;
      // Andere Fehler: auf Download ausweichen.
    }
  }
  return saveFile(blob, filename, type);
}
