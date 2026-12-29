import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { FloorCodeKind } from '@uptimo/shared';

/**
 * The gate codes (ADR 0340), exactly as the Floor Mode app checks them (BreakCode.kt): `UPTIMO-<KIND>:<window>:<tag>`,
 * window = seconds since 1970 / 30, tag = the first 8 bytes, in hex, of HMAC-SHA256(key, message) where the message is
 * the window for a break code and `KIND:window` for the others. The key's bytes are its text as UTF-8.
 */
export const CODE_WINDOW_SECONDS = 30;

export function windowAt(nowMs: number): number {
  return Math.floor(nowMs / 1000 / CODE_WINDOW_SECONDS);
}

export function codeTag(secret: string, kind: FloorCodeKind, window: number): string {
  const message = kind === 'break' ? String(window) : `${kind.toUpperCase()}:${window}`;
  return createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(message, 'utf8')
    .digest()
    .subarray(0, 8)
    .toString('hex');
}

export function gateCode(secret: string, kind: FloorCodeKind, window: number): string {
  return `UPTIMO-${kind.toUpperCase()}:${window}:${codeTag(secret, kind, window)}`;
}

/** A new key: 32 random bytes, base64url, 43 characters. */
export function newSecret(): string {
  return randomBytes(32).toString('base64url');
}

/** A device token the phone or screen keeps: `fd_` and 32 random bytes. */
export function newDeviceToken(): string {
  return `fd_${randomBytes(32).toString('base64url')}`;
}

const PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** A pairing code: 12 characters a person can read aloud or type (no 0/O, 1/I). */
export function newPairCode(): string {
  let code = '';
  for (let i = 0; i < 12; i++) code += PAIR_ALPHABET[randomInt(PAIR_ALPHABET.length)];
  return code;
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}
