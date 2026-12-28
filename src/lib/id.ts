/**
 * Zufällige ID. Nutzt getRandomValues, weil randomUUID nur in sicheren
 * Kontexten existiert (z. B. nicht beim Test im WLAN über http).
 */
export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
