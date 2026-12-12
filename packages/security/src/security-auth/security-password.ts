import {
  createHash,
  pbkdf2,
  pbkdf2Sync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(pbkdf2);
const iterations = 600_000;
const keyBytes = 32;
const digest = 'sha256';
const prefix = ['pbkdf2-sha256', String(iterations)].join('$');
const legacyFormat = /^[a-f0-9]{64}$/u;

function encode(salt: Buffer, key: Buffer): string {
  return [prefix, salt.toString('hex'), key.toString('hex')].join('$');
}

// Only accept known parameters. Stored data cannot increase the cost of a login.
function decode(stored: string) {
  if (!stored.startsWith(prefix + '$')) return undefined;
  const match = stored
    .slice(prefix.length + 1)
    .match(/^([a-f0-9]{32})\$([a-f0-9]{64})$/u);
  return match
    ? { salt: Buffer.from(match[1], 'hex'), key: Buffer.from(match[2], 'hex') }
    : undefined;
}

function matchesLegacy(password: string, stored: string): boolean {
  return (
    legacyFormat.test(stored) &&
    timingSafeEqual(
      createHash(digest).update(password).digest(),
      Buffer.from(stored, 'hex'),
    )
  );
}

export function hashSecurityPassword(password: string): string {
  const salt = randomBytes(16);
  return encode(salt, pbkdf2Sync(password, salt, iterations, keyBytes, digest));
}

export async function hashSecurityPasswordAsync(
  password: string,
): Promise<string> {
  const salt = randomBytes(16);
  return encode(
    salt,
    await deriveKey(password, salt, iterations, keyBytes, digest),
  );
}

export function verifySecurityPassword(
  password: string,
  passwordHash: string,
): boolean {
  const parsed = decode(passwordHash);
  if (!parsed) return matchesLegacy(password, passwordHash);
  const key = pbkdf2Sync(password, parsed.salt, iterations, keyBytes, digest);
  return timingSafeEqual(key, parsed.key);
}

// Use the worker pool on public paths. Missing and legacy accounts do the same
// amount of KDF work as current accounts, including on unsuccessful attempts.
export async function verifyLoginPassword(
  password: string,
  stored = '',
): Promise<{
  valid: boolean;
  upgradedHash?: string;
}> {
  if (typeof password !== 'string') return { valid: false };
  const parsed = decode(stored);
  const salt = parsed?.salt ?? randomBytes(16);
  const key = await deriveKey(password, salt, iterations, keyBytes, digest);
  if (parsed) return { valid: timingSafeEqual(key, parsed.key) };
  if (!matchesLegacy(password, stored)) return { valid: false };
  return { valid: true, upgradedHash: encode(salt, key) };
}
