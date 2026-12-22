import type { ResolvedSseC } from '../types/s3';
import type { SseCKeyConfig, SseCKeyFormat } from '../types/workspace';
import { base64ToBytes, bytesToBase64, md5Base64 } from './md5';

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().replace(/^0x/i, '').replace(/\s+/g, '');
  if (!/^[0-9a-fA-F]+$/.test(clean) || clean.length % 2 !== 0) {
    throw new Error('Hex key must contain only hexadecimal characters (0-9, a-f).');
  }
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export async function deriveSseCKeyBytes(
  format: SseCKeyFormat,
  value: string,
): Promise<Uint8Array> {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error('SSE-C key value cannot be empty.');
  }

  if (format === 'base64') {
    let bytes: Uint8Array;
    try {
      bytes = base64ToBytes(trimmed);
    } catch {
      throw new Error('Invalid Base64 string for SSE-C key.');
    }
    if (bytes.length !== 32) {
      throw new Error(`Base64 SSE-C key must decode to exactly 32 bytes (256 bits). Got ${bytes.length} bytes.`);
    }
    return bytes;
  }

  if (format === 'hex') {
    const bytes = hexToBytes(trimmed);
    if (bytes.length !== 32) {
      throw new Error(`Hex SSE-C key must be exactly 64 hex characters (32 bytes / 256 bits). Got ${bytes.length} bytes.`);
    }
    return bytes;
  }

  // passphrase: derive deterministic 256-bit key via SHA-256
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return new Uint8Array(hash);
}

export async function resolveSseC(config?: SseCKeyConfig | null): Promise<ResolvedSseC | undefined> {
  if (!config || !config.value.trim()) return undefined;
  const keyBytes = await deriveSseCKeyBytes(config.format, config.value);
  return {
    algorithm: 'AES256',
    keyBase64: bytesToBase64(keyBytes),
    md5Base64: md5Base64(keyBytes),
    label: config.label,
    source: config,
  };
}

export function sseCParams(sseC?: ResolvedSseC): Record<string, string> {
  if (!sseC) return {};
  return {
    SSECustomerAlgorithm: sseC.algorithm,
    SSECustomerKey: sseC.keyBase64,
    SSECustomerKeyMD5: sseC.md5Base64,
  };
}

export function copySourceSseCParams(sseC?: ResolvedSseC): Record<string, string> {
  if (!sseC) return {};
  return {
    CopySourceSSECustomerAlgorithm: sseC.algorithm,
    CopySourceSSECustomerKey: sseC.keyBase64,
    CopySourceSSECustomerKeyMD5: sseC.md5Base64,
  };
}

export function generateRandomSseCBase64(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return bytesToBase64(bytes);
}

export function isInsecureEndpointForSseC(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSseCError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
  const msg = (e.message || '').toLowerCase();
  const name = (e.name || e.Code || '').toLowerCase();
  const status = e.$metadata?.httpStatusCode;

  if (msg.includes('server side encryption') || msg.includes('customer') || msg.includes('sse-c')) {
    return true;
  }
  if (msg.includes('encryption key') || msg.includes('requests specifying server side')) {
    return true;
  }
  if (name === 'invalidargument' && msg.includes('encryption')) {
    return true;
  }
  if (status === 400 && (msg.includes('invalid') || msg.includes('bad request')) && msg.includes('key')) {
    return true;
  }
  if (status === 403 && msg.includes('access denied')) {
    // S3 returns 403 AccessDenied for wrong SSE-C key too! Caller can check context.
    return false;
  }
  return false;
}

export function isLikelyWrongSseCKey(err: unknown, usedSseC: boolean): boolean {
  if (isSseCError(err)) return true;
  if (!usedSseC || !err || typeof err !== 'object') return false;
  const e = err as { $metadata?: { httpStatusCode?: number }; name?: string; message?: string };
  const status = e.$metadata?.httpStatusCode;
  if (status === 403 || status === 400) {
    const msg = (e.message || '').toLowerCase();
    return msg.includes('access denied') || msg.includes('invalid') || msg.includes('signature') || msg.includes('checksum') || msg.includes('md5');
  }
  return false;
}
