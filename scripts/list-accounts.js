import { createGmailVault } from '../src/gmail-vault.js';

const vault = createGmailVault();
const accounts = await vault.listAccounts();

console.log(
  JSON.stringify(
    {
      count: accounts.length,
      accounts
    },
    null,
    2
  )
);

await vault.close();
