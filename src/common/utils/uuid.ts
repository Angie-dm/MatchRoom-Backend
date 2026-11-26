import { createHash, randomBytes } from 'node:crypto';

/**
 * Generates a UUID v7 (time-ordered) value.
 *
 * The schema keeps `gen_random_uuid()` as the database default so rows created
 * outside the application still work, but chat messages use v7 so the primary
 * key order matches chronological order and keyset pagination is stable.
 */
export function uuidv7(): string {
  const bytes = randomBytes(16);
  const timestamp = BigInt(Date.now());

  bytes[0] = Number((timestamp >> 40n) & 0xffn);
  bytes[1] = Number((timestamp >> 32n) & 0xffn);
  bytes[2] = Number((timestamp >> 24n) & 0xffn);
  bytes[3] = Number((timestamp >> 16n) & 0xffn);
  bytes[4] = Number((timestamp >> 8n) & 0xffn);
  bytes[5] = Number(timestamp & 0xffn);

  // Version 7 and RFC 4122 variant.
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  return formatUuid(bytes);
}

/** Builds a deterministic UUID from a seed string (used by idempotent seeds). */
export function stableUuid(seed: string): string {
  const digest = createHash('sha256').update(seed).digest().subarray(0, 16);

  digest[6] = (digest[6] & 0x0f) | 0x40;
  digest[8] = (digest[8] & 0x3f) | 0x80;

  return formatUuid(digest);
}

function formatUuid(bytes: Buffer): string {
  const hex = bytes.toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}
