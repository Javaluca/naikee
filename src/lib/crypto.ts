import type { EncryptedBlob } from '../types/workspace';
import { base64ToBytes, bytesToBase64 } from './md5';

const PBKDF2_ITERATIONS = 210_000;
const VAULT_VERIFIER_TEXT = 'naikee-vault-ok-v1';

async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS,
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptString(
  plaintext: string,
  passphrase: string,
): Promise<EncryptedBlob> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
  const enc = new TextEncoder();
  const ctBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    enc.encode(plaintext),
  );

  return {
    v: 1,
    alg: 'AES-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ctBuffer)),
  };
}

export async function decryptString(
  blob: EncryptedBlob,
  passphrase: string,
): Promise<string> {
  const salt = base64ToBytes(blob.salt);
  const iv = base64ToBytes(blob.iv);
  const ct = base64ToBytes(blob.ct);
  const key = await deriveKey(passphrase, salt, blob.iterations);

  const ptBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ct as BufferSource,
  );

  return new TextDecoder().decode(ptBuffer);
}

export async function encryptJson<T>(data: T, passphrase: string): Promise<EncryptedBlob> {
  return encryptString(JSON.stringify(data), passphrase);
}

export async function decryptJson<T>(blob: EncryptedBlob, passphrase: string): Promise<T> {
  const raw = await decryptString(blob, passphrase);
  return JSON.parse(raw) as T;
}

export async function createVaultVerifier(passphrase: string): Promise<EncryptedBlob> {
  return encryptString(VAULT_VERIFIER_TEXT, passphrase);
}

export async function verifyVaultPassphrase(
  verifier: EncryptedBlob,
  passphrase: string,
): Promise<boolean> {
  try {
    const result = await decryptString(verifier, passphrase);
    return result === VAULT_VERIFIER_TEXT;
  } catch {
    return false;
  }
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
