import { describe, expect, it } from 'vitest';
import { decryptText, DecryptError, encryptText, fromBase64, PBKDF2_ITERATIONS, toBase64 } from './crypto';

const PLAIN = JSON.stringify({ app: 'lotlinie', note: 'Ünïcödé ✓', n: Array.from({ length: 500 }, (_, i) => i) });

async function kind(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return 'ok';
  } catch (e) {
    return e instanceof DecryptError ? e.kind : 'other';
  }
}

describe('verschlüsseltes Backup', () => {
  it('ver- und entschlüsselt verlustfrei', async () => {
    const f = await encryptText(PLAIN, 'geheim 123');
    expect(f).toMatchObject({
      format: 'lotlinie-verschluesselt',
      version: 1,
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: PBKDF2_ITERATIONS },
      cipher: { name: 'AES-GCM', tagLength: 128 },
    });
    expect(PBKDF2_ITERATIONS).toBeGreaterThanOrEqual(600_000);
    expect(JSON.stringify(f)).not.toContain('Ünïcödé');
    expect(await decryptText(JSON.parse(JSON.stringify(f)), 'geheim 123')).toBe(PLAIN);
  });

  it('nutzt bei jedem Export neues Salt und neuen IV', async () => {
    const a = await encryptText(PLAIN, 'pw-123456');
    const b = await encryptText(PLAIN, 'pw-123456');
    expect(a.kdf.salt).not.toBe(b.kdf.salt);
    expect(a.cipher.iv).not.toBe(b.cipher.iv);
    expect(a.data).not.toBe(b.data);
    expect(fromBase64(a.kdf.salt)).toHaveLength(16);
    expect(fromBase64(a.cipher.iv)).toHaveLength(12);
  });

  it('meldet falsches Passwort und veränderte Dateien', async () => {
    const f = await encryptText(PLAIN, 'richtig-123');
    expect(await kind(decryptText(f, 'falsch-123'))).toBe('password');
    const bytes = fromBase64(f.data);
    bytes[10] = bytes[10]! ^ 1;
    expect(await kind(decryptText({ ...f, data: toBase64(bytes) }, 'richtig-123'))).toBe('password');
    // Auch veränderte Kopfdaten fallen auf (gebunden als additional data).
    expect(await kind(decryptText({ ...f, kdf: { ...f.kdf, iterations: PBKDF2_ITERATIONS + 1 } }, 'richtig-123'))).toBe('password');
  });

  it('erkennt beschädigte oder unbekannte Dateien', async () => {
    const f = await encryptText(PLAIN, 'richtig-123');
    expect(await kind(decryptText(null, 'x'))).toBe('corrupt');
    expect(await kind(decryptText({ ...f, data: '%%%' }, 'richtig-123'))).toBe('corrupt');
    expect(await kind(decryptText({ ...f, kdf: { ...f.kdf, iterations: 1000 } }, 'richtig-123'))).toBe('corrupt');
    expect(await kind(decryptText({ ...f, cipher: { ...f.cipher, iv: toBase64(new Uint8Array(5)) } }, 'richtig-123'))).toBe('corrupt');
    expect(await kind(decryptText({ ...f, version: 2 }, 'richtig-123'))).toBe('unsupported');
  });

  it('verweigert zu wenige Durchläufe', async () => {
    await expect(encryptText(PLAIN, 'x', 1000)).rejects.toThrow();
  });
});
