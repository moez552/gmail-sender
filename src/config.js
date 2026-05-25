import 'dotenv/config';
import { Buffer } from 'node:buffer';

const required = [
  'APP_BASE_URL',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'SESSION_SECRET',
  'TOKEN_ENCRYPTION_KEY'
];

export function readConfig() {
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  const appBaseUrl = process.env.APP_BASE_URL.replace(/\/+$/, '');
  const encryptionKey = parseEncryptionKey(process.env.TOKEN_ENCRYPTION_KEY);

  return {
    appBaseUrl,
    port: Number(process.env.PORT || 3000),
    nodeEnv: process.env.NODE_ENV || 'development',
    googleClientId: process.env.GOOGLE_CLIENT_ID,
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
    sessionSecret: process.env.SESSION_SECRET,
    tokenEncryptionKey: encryptionKey,
    connectInviteToken: process.env.CONNECT_INVITE_TOKEN || '',
    dataFile: process.env.DATA_FILE || './data/sdr-db.json',
    databaseUrl: process.env.DATABASE_URL || ''
  };
}

export function parseEncryptionKey(value) {
  const trimmed = String(value || '').trim();
  const base64 = Buffer.from(trimmed, 'base64');
  if (base64.length === 32) return base64;

  if (/^[a-f0-9]{64}$/i.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }

  throw new Error('TOKEN_ENCRYPTION_KEY must be 32 bytes encoded as base64 or 64 hex characters.');
}
