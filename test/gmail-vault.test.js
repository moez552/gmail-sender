import test from 'node:test';
import assert from 'node:assert/strict';
import { gmailScopes } from '../src/gmail.js';

test('gmail OAuth scopes are limited to send and readonly access', () => {
  assert.deepEqual(gmailScopes, [
    'https://www.googleapis.com/auth/gmail.send',
    'https://www.googleapis.com/auth/gmail.readonly'
  ]);
});
