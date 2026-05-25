import { readConfig } from '../src/config.js';
import { JsonStore, PostgresStore } from '../src/storage.js';

try {
  const config = readConfig();
  if (!config.databaseUrl) {
    throw new Error('DATABASE_URL is required to migrate local JSON storage to Postgres.');
  }

  const source = new JsonStore(config.dataFile);
  const target = new PostgresStore(config.databaseUrl);
  const db = await source.read();

  let migrated = 0;
  for (const account of db.gmailAccounts) {
    await target.upsertAccountByEmail({
      id: account.id,
      email: account.email,
      status: account.status || 'active',
      scopes: account.scopes || [],
      lastHistoryId: account.lastHistoryId || null,
      encryptedTokens: account.encryptedTokens,
      connectedAt: account.connectedAt,
      updatedAt: account.updatedAt
    });
    migrated += 1;
  }

  await target.close();
  console.log(`Migrated ${migrated} Gmail account(s) to Postgres.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
