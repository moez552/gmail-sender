import { readConfig } from './config.js';

try {
  const config = readConfig();
  const callbackUrl = `${config.appBaseUrl}/oauth/google/callback`;
  console.log('Configuration looks valid.');
  console.log(`OAuth redirect URI: ${callbackUrl}`);
  console.log(`Storage: ${config.databaseUrl ? 'Postgres via DATABASE_URL' : config.dataFile}`);
  console.log('Vault access: use src/gmail-vault.js or npm run gmail:accounts.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
