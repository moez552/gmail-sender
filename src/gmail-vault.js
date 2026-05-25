import { readConfig } from './config.js';
import { decryptJson } from './crypto.js';
import { getGmailClient } from './gmail.js';
import { createStore } from './storage.js';

export class GmailVault {
  constructor(config = readConfig(), store = createStore(config)) {
    this.config = config;
    this.store = store;
  }

  async listAccounts() {
    const accounts = await this.store.listAccounts();
    return accounts.map(toPublicAccount);
  }

  async getAccount(identifier) {
    const account = await this.store.findAccount(identifier);
    if (!account) {
      throw new Error(`No connected Gmail account found for "${identifier}".`);
    }
    if (account.status !== 'active' || !account.encryptedTokens) {
      throw new Error(`Gmail account "${account.email}" is not active.`);
    }
    return account;
  }

  async getClient(identifier) {
    const account = await this.getAccount(identifier);
    const refreshToken = this.getRefreshToken(account);
    return {
      account: toPublicAccount(account),
      gmail: getGmailClient(this.config, refreshToken)
    };
  }

  getRefreshToken(account) {
    return decryptJson(account.encryptedTokens, this.config.tokenEncryptionKey).refresh_token;
  }

  async close() {
    if (typeof this.store.close === 'function') {
      await this.store.close();
    }
  }
}

export function createGmailVault(options = {}) {
  const config = options.config || readConfig();
  const store = options.store || createStore(config);
  return new GmailVault(config, store);
}

export async function getGmailClientForAccount(identifier, options = {}) {
  return createGmailVault(options).getClient(identifier);
}

export async function listConnectedGmailAccounts(options = {}) {
  return createGmailVault(options).listAccounts();
}

export function toPublicAccount(account) {
  return {
    id: account.id,
    email: account.email,
    status: account.status,
    scopes: account.scopes || [],
    connectedAt: account.connectedAt,
    updatedAt: account.updatedAt,
    lastHistoryId: account.lastHistoryId
  };
}
