import test from 'node:test';
import assert from 'node:assert/strict';
import { gmailScopes } from '../src/gmail.js';

test('gmail OAuth scopes allow sending, reading, and label modification', () => {
  assert.deepEqual(gmailScopes, [
    'https://www.googleapis.com/auth/gmail.send',
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/gmail.modify'
  ]);
});
