import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, JsonStore, PostgresStore } from '../src/storage.js';

test('createStore uses local JSON storage by default', () => {
  const store = createStore({ dataFile: './data/test.json', databaseUrl: '' });
  assert.equal(store instanceof JsonStore, true);
});

test('createStore uses Postgres storage when DATABASE_URL is configured', async () => {
  const store = createStore({
    dataFile: './data/test.json',
    databaseUrl: 'postgresql://user:password@localhost:5432/example'
  });

  assert.equal(store instanceof PostgresStore, true);
  await store.close();
});
