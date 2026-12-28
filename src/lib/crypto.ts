/**
 * Verschlüsselte Backups mit der Web Crypto API des Browsers.
 * AES-256-GCM, Schlüssel per PBKDF2 (SHA-256, mindestens 600.000 Durchläufe).
 * Salt und IV sind bei jedem Export neu und zufällig. Formatversion und Parameter
 * stehen unverschlüsselt in der Datei und sind als "additional data" an den
 * Geheimtext gebunden, sodass Änderungen daran auffallen.
 */

export const ENCRYPTED_FORMAT = 'lotlinie-verschluesselt';
export const ENCRYPTED_VERSION = 1;
export const PBKDF2_ITERATIONS = 600_000;
const MAX_ITERATIONS = 10_000_000;

export interface EncryptedFile {
  format: typeof ENCRYPTED_FORMAT;
  version: number;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM'; iv: string; tagLength: 128 };
  data: string;
}

export class DecryptError extends Error {
  override name = 'DecryptError';
  constructor(
    readonly kind: 'corrupt' | 'password' | 'unsupported',
    message: string,
  ) {
    super(message);
  }
}

export function cryptoAvailable(): boolean {
  return typeof crypto !== 'undefined' && typeof crypto.subtle?.importKey === 'function';
}

export async function encryptText(plain: string, password: string, iterations = PBKDF2_ITERATIONS): Promise<EncryptedFile> {
  if (iterations < PBKDF2_ITERATIONS) throw new RangeError('Zu wenige Durchläufe.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const header = {
    format: ENCRYPTED_FORMAT,
    version: ENCRYPTED_VERSION,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: toBase64(salt) },
    cipher: { name: 'AES-GCM', iv: toBase64(iv), tagLength: 128 },
  } as const;
  const key = await deriveKey(password, salt, iterations);
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, tagLength: 128, additionalData: aad(header) },
    key,
    new TextEncoder().encode(plain),
  );
  return { ...header, data: toBase64(new Uint8Array(cipher)) };
}

export async function decryptText(file: unknown, password: string): Promise<string> {
  const f = validate(file);
  const salt = fromBase64(f.kdf.salt);
  const iv = fromBase64(f.cipher.iv);
  const data = fromBase64(f.data);
  if (salt.length < 16 || iv.length !== 12 || data.length < 16) throw corrupt();
  const key = await deriveKey(password, salt, f.kdf.iterations);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128, additionalData: aad(f) }, key, data);
  } catch {
    // GCM unterscheidet nicht zwischen falschem Passwort und veränderter Datei.
    throw new DecryptError('password', 'Das Passwort ist falsch, oder die Datei wurde verändert.');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(plain);
  } catch {
    throw corrupt();
  }
}

function corrupt() {
  return new DecryptError('corrupt', 'Die Datei ist beschädigt.');
}

function validate(x: unknown): EncryptedFile {
  if (typeof x !== 'object' || x === null) throw corrupt();
  const f = x as Record<string, unknown>;
  if (f.format !== ENCRYPTED_FORMAT) throw corrupt();
  if (f.version !== ENCRYPTED_VERSION) {
    throw new DecryptError('unsupported', 'Dieses verschlüsselte Backup stammt aus einer neueren Version der App.');
  }
  const kdf = f.kdf as Record<string, unknown> | undefined;
  const cipher = f.cipher as Record<string, unknown> | undefined;
  if (
    !kdf ||
    !cipher ||
    kdf.name !== 'PBKDF2' ||
    kdf.hash !== 'SHA-256' ||
    typeof kdf.iterations !== 'number' ||
    !Number.isInteger(kdf.iterations) ||
    kdf.iterations < PBKDF2_ITERATIONS ||
    kdf.iterations > MAX_ITERATIONS ||
    typeof kdf.salt !== 'string' ||
    cipher.name !== 'AES-GCM' ||
    cipher.tagLength !== 128 ||
    typeof cipher.iv !== 'string' ||
    typeof f.data !== 'string'
  ) {
    throw corrupt();
  }
  return f as unknown as EncryptedFile;
}

/** Kopfdaten in fester Reihenfolge, gebunden an den Geheimtext. */
function aad(h: Pick<EncryptedFile, 'format' | 'version' | 'kdf' | 'cipher'>): Uint8Array<ArrayBuffer> {
  const canonical = JSON.stringify([
    h.format,
    h.version,
    h.kdf.name,
    h.kdf.hash,
    h.kdf.iterations,
    h.kdf.salt,
    h.cipher.name,
    h.cipher.iv,
    h.cipher.tagLength,
  ]);
  return new TextEncoder().encode(canonical);
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(s);
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  let bin: string;
  try {
    bin = atob(text);
  } catch {
    throw corrupt();
  }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
