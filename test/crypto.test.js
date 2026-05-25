import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { decryptJson, encryptJson, safeEqual } from '../src/crypto.js';
import { parseEncryptionKey } from '../src/config.js';

test('encryptJson and decryptJson round trip payloads', () => {
  const key = crypto.randomBytes(32);
  const encrypted = encryptJson({ refresh_token: 'token-123' }, key);
  assert.notEqual(encrypted.data, 'token-123');
  assert.deepEqual(decryptJson(encrypted, key), { refresh_token: 'token-123' });
});

test('parseEncryptionKey accepts base64 and hex 32 byte keys', () => {
  const key = crypto.randomBytes(32);
  assert.equal(parseEncryptionKey(key.toString('base64')).length, 32);
  assert.equal(parseEncryptionKey(key.toString('hex')).length, 32);
});

test('safeEqual compares without throwing for different lengths', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abcd'), false);
});
