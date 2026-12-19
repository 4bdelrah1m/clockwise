/* PIN hashing via Web Crypto PBKDF2-SHA256. Plaintext PINs are never stored. */

export const PIN_ITERATIONS = 120_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

function getCrypto(): Crypto {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
    throw new Error('Web Crypto is not available in this environment.');
  }
  return globalThis.crypto;
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function generateSalt(): Uint8Array {
  const salt = new Uint8Array(SALT_BYTES);
  getCrypto().getRandomValues(salt);
  return salt;
}

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<string> {
  const subtle = getCrypto().subtle;
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const saltBytes = new Uint8Array(salt.byteLength);
  saltBytes.set(salt);
  const bits = await subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
    keyMaterial,
    HASH_BITS,
  );
  return bytesToBase64(new Uint8Array(bits));
}

export interface PinHash {
  hash: string;
  salt: string;
  iterations: number;
}

/** Hash a new PIN with a fresh random salt. */
export async function hashPin(pin: string, iterations: number = PIN_ITERATIONS): Promise<PinHash> {
  if (!isValidPin(pin)) throw new Error('PIN must be 4 to 6 digits.');
  const salt = generateSalt();
  const hash = await derive(pin, salt, iterations);
  return { hash, salt: bytesToBase64(salt), iterations };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Verify a PIN against a stored salted hash. */
export async function verifyPin(pin: string, stored: PinHash): Promise<boolean> {
  if (!isValidPin(pin) || !stored.salt || !stored.hash) return false;
  try {
    const salt = base64ToBytes(stored.salt);
    const candidate = await derive(pin, salt, stored.iterations);
    return timingSafeEqual(candidate, stored.hash);
  } catch {
    return false;
  }
}
