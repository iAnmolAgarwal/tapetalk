// The vault: encryption at rest and keyed lookups.
//
// - encrypt/decrypt: AES-256-GCM, a fresh 12-byte nonce on every write. Optional
//   associated data binds a value to its row (for example "shopId:cardId"), so an
//   encrypted body copied into another row will not decrypt.
// - hmac: HMAC-SHA-256, for looking up phone numbers without storing them in the clear.
// - secret(label): a separate 32-byte key for other server secrets (the PIN pepper).
//
// The master key comes from DATA_KEY. Without it, a random key is made on first
// start and written to <data dir>/data.key (owner-only file). The key is never put
// in the database.
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const VERSION = 'v1';
export const KEY_FILE = 'data.key';

// DATA_KEY may be 64 hex characters, base64 of 32 bytes, or any long passphrase.
function parseKey(text) {
  const s = String(text).trim();
  if (/^[0-9a-fA-F]{64}$/.test(s)) return Buffer.from(s, 'hex');
  const b = Buffer.from(s, 'base64');
  if (b.length === 32 && /^[A-Za-z0-9+/_-]+=*$/.test(s)) return b;
  if (s.length < 16) throw new Error('DATA_KEY is too short (use 64 hex characters)');
  return Buffer.from(hkdfSync('sha256', Buffer.from(s, 'utf8'), 'tapetalk', 'passphrase', 32));
}

function loadMasterKey(dataDir, dataKey) {
  if (dataKey) return { key: parseKey(dataKey), source: 'env' };
  mkdirSync(dataDir, { recursive: true });
  const file = join(dataDir, KEY_FILE);
  if (!existsSync(file)) {
    try {
      writeFileSync(file, randomBytes(32).toString('hex') + '\n', { mode: 0o600, flag: 'wx' });
    } catch (err) {
      if (err.code !== 'EEXIST') throw err; // another process made it first: use theirs
    }
  }
  return { key: parseKey(readFileSync(file, 'utf8')), source: 'file' };
}

export function createVault({ dataDir, dataKey = '' }) {
  const { key: master, source } = loadMasterKey(dataDir, dataKey);
  const derive = (label) => Buffer.from(hkdfSync('sha256', master, Buffer.alloc(0), `tapetalk ${label}`, 32));
  const encKey = derive('encrypt');
  const macKey = derive('hmac');

  return {
    source,
    /** Encrypts a string. Returns "v1.<base64 nonce|tag|ciphertext>". */
    encrypt(plaintext, aad = '') {
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', encKey, nonce);
      if (aad) cipher.setAAD(Buffer.from(aad, 'utf8'));
      const ct = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
      return `${VERSION}.${Buffer.concat([nonce, cipher.getAuthTag(), ct]).toString('base64')}`;
    },
    /** Decrypts what encrypt made. Throws if the value or its associated data was changed. */
    decrypt(sealed, aad = '') {
      const parts = String(sealed).split('.');
      if (parts.length !== 2 || parts[0] !== VERSION || !parts[1]) throw new Error('Unknown vault format');
      const raw = Buffer.from(parts[1], 'base64');
      if (raw.length < 28) throw new Error('Unknown vault format');
      const decipher = createDecipheriv('aes-256-gcm', encKey, raw.subarray(0, 12), { authTagLength: 16 });
      decipher.setAuthTag(raw.subarray(12, 28));
      if (aad) decipher.setAAD(Buffer.from(aad, 'utf8'));
      return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    },
    /** Keyed hash for lookups (hex). Same input, same output; not reversible without the key. */
    hmac(value) {
      return createHmac('sha256', macKey).update(String(value), 'utf8').digest('hex');
    },
    /** A separate secret derived from the master key, e.g. secret('pin'). */
    secret: derive,
  };
}
