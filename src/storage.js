import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const { Pool } = pg;

const emptyDb = () => ({
  version: 1,
  gmailAccounts: [],
  oauthStates: []
});

export class JsonStore {
  constructor(filePath) {
    this.filePath = path.resolve(filePath);
    this.writeQueue = Promise.resolve();
  }

  async read() {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const db = JSON.parse(raw);
      return {
        version: db.version || 1,
        gmailAccounts: Array.isArray(db.gmailAccounts) ? db.gmailAccounts : [],
        oauthStates: Array.isArray(db.oauthStates) ? db.oauthStates : []
      };
    } catch (error) {
      if (error.code === 'ENOENT') return emptyDb();
      throw error;
    }
  }

  async write(db) {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    await fs.writeFile(tmp, `${JSON.stringify(db, null, 2)}\n`);
    await fs.rename(tmp, this.filePath);
  }

  async mutate(mutator) {
    const run = this.writeQueue.catch(() => {}).then(async () => {
      const db = await this.read();
      const result = await mutator(db);
      await this.write(db);
      return result;
    });
    this.writeQueue = run.catch(() => {});
    return run;
  }

  async listAccounts() {
    const db = await this.read();
    return db.gmailAccounts.sort((a, b) => b.connectedAt.localeCompare(a.connectedAt));
  }

  async getAccount(id) {
    const db = await this.read();
    return db.gmailAccounts.find((account) => account.id === id) || null;
  }

  async getAccountByEmail(email) {
    const db = await this.read();
    return (
      db.gmailAccounts.find(
        (account) => account.email.toLowerCase() === String(email || '').toLowerCase()
      ) || null
    );
  }

  async findAccount(identifier) {
    const db = await this.read();
    const needle = String(identifier || '').trim().toLowerCase();
    return (
      db.gmailAccounts.find(
        (account) => account.id === String(identifier || '') || account.email.toLowerCase() === needle
      ) || null
    );
  }

  async upsertAccountByEmail(accountInput) {
    return this.mutate((db) => {
      const now = new Date().toISOString();
      const existing = db.gmailAccounts.find(
        (account) => account.email.toLowerCase() === accountInput.email.toLowerCase()
      );

      if (existing) {
        delete existing.apiEnabled;
        delete existing.operatorEnabled;
        delete existing.lastSyncedAt;
        delete existing.ownerName;
        delete existing.ownerEmail;
        Object.assign(existing, {
          ...accountInput,
          id: existing.id,
          connectedAt: existing.connectedAt,
          updatedAt: now,
          status: 'active'
        });
        return existing;
      }

      const account = {
        id: randomUUID(),
        status: 'active',
        connectedAt: now,
        updatedAt: now,
        ...accountInput
      };
      db.gmailAccounts.push(account);
      return account;
    });
  }

  async createOAuthState(input) {
    return this.mutate((db) => {
      const state = {
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        ...input
      };
      db.oauthStates.push(state);
      return state;
    });
  }

  async consumeOAuthState(id) {
    return this.mutate((db) => {
      const index = db.oauthStates.findIndex((state) => state.id === id);
      if (index === -1) return null;
      const [state] = db.oauthStates.splice(index, 1);
      if (new Date(state.expiresAt).getTime() < Date.now()) return null;
      return state;
    });
  }
}

export class PostgresStore {
  constructor(databaseUrl, options = {}) {
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is required for PostgresStore.');
    }

    this.pool =
      options.pool ||
      new Pool({
        connectionString: databaseUrl,
        max: Number(process.env.DATABASE_POOL_MAX || 5),
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
        ssl: resolveSsl(databaseUrl)
      });
    this.ready = null;
  }

  async init() {
    if (!this.ready) {
      this.ready = this.pool.query(schemaSql).catch((error) => {
        this.ready = null;
        throw error;
      });
    }
    await this.ready;
  }

  async listAccounts() {
    await this.init();
    const result = await this.pool.query(
      `${accountSelectSql}
       order by connected_at desc`
    );
    return result.rows.map(rowToAccount);
  }

  async getAccount(id) {
    await this.init();
    const result = await this.pool.query(`${accountSelectSql} where id::text = $1 limit 1`, [
      String(id || '')
    ]);
    return result.rows[0] ? rowToAccount(result.rows[0]) : null;
  }

  async getAccountByEmail(email) {
    await this.init();
    const result = await this.pool.query(`${accountSelectSql} where email_key = $1 limit 1`, [
      normalizeEmail(email)
    ]);
    return result.rows[0] ? rowToAccount(result.rows[0]) : null;
  }

  async findAccount(identifier) {
    await this.init();
    const result = await this.pool.query(
      `${accountSelectSql}
       where id::text = $1 or email_key = $2
       limit 1`,
      [String(identifier || '').trim(), normalizeEmail(identifier)]
    );
    return result.rows[0] ? rowToAccount(result.rows[0]) : null;
  }

  async upsertAccountByEmail(accountInput) {
    await this.init();
    const now = new Date().toISOString();
    const id = accountInput.id || randomUUID();
    const connectedAt = accountInput.connectedAt || now;
    const updatedAt = accountInput.updatedAt || now;
    const result = await this.pool.query(
      `insert into gmail_accounts (
          id,
          email,
          email_key,
          status,
          scopes,
          last_history_id,
          encrypted_tokens,
          connected_at,
          updated_at
        )
        values ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8, $9)
        on conflict (email_key) do update
        set
          email = excluded.email,
          status = excluded.status,
          scopes = excluded.scopes,
          last_history_id = excluded.last_history_id,
          encrypted_tokens = excluded.encrypted_tokens,
          updated_at = excluded.updated_at
        returning
          id,
          email,
          status,
          scopes,
          last_history_id,
          encrypted_tokens,
          connected_at,
          updated_at`,
      [
        id,
        accountInput.email,
        normalizeEmail(accountInput.email),
        accountInput.status || 'active',
        JSON.stringify(accountInput.scopes || []),
        accountInput.lastHistoryId || null,
        JSON.stringify(accountInput.encryptedTokens),
        connectedAt,
        updatedAt
      ]
    );

    return rowToAccount(result.rows[0]);
  }

  async createOAuthState(input) {
    await this.init();
    await this.pool.query('delete from oauth_states where expires_at < now()');

    const state = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      ...input
    };

    const payload = { ...state };
    delete payload.id;
    delete payload.createdAt;
    delete payload.expiresAt;

    await this.pool.query(
      `insert into oauth_states (id, created_at, expires_at, payload)
       values ($1, $2, $3, $4::jsonb)`,
      [state.id, state.createdAt, state.expiresAt, JSON.stringify(payload)]
    );

    return state;
  }

  async consumeOAuthState(id) {
    await this.init();
    const result = await this.pool.query(
      `delete from oauth_states
       where id::text = $1
       returning id, created_at, expires_at, payload`,
      [String(id || '')]
    );

    if (!result.rows[0]) return null;
    const state = rowToOAuthState(result.rows[0]);
    if (new Date(state.expiresAt).getTime() < Date.now()) return null;
    return state;
  }

  async close() {
    await this.pool.end();
  }
}

export function createStore(config) {
  if (config.databaseUrl) {
    return new PostgresStore(config.databaseUrl);
  }
  return new JsonStore(config.dataFile);
}

const accountSelectSql = `select
  id,
  email,
  status,
  scopes,
  last_history_id,
  encrypted_tokens,
  connected_at,
  updated_at
from gmail_accounts`;

const schemaSql = `
create table if not exists gmail_accounts (
  id uuid primary key,
  email text not null,
  email_key text not null unique,
  status text not null default 'active',
  scopes jsonb not null default '[]'::jsonb,
  last_history_id text,
  encrypted_tokens jsonb not null,
  connected_at timestamptz not null,
  updated_at timestamptz not null
);

create index if not exists gmail_accounts_connected_at_idx
  on gmail_accounts (connected_at desc);

create table if not exists oauth_states (
  id uuid primary key,
  created_at timestamptz not null,
  expires_at timestamptz not null,
  payload jsonb not null default '{}'::jsonb
);

create index if not exists oauth_states_expires_at_idx
  on oauth_states (expires_at);
`;

function rowToAccount(row) {
  return {
    id: row.id,
    email: row.email,
    status: row.status,
    scopes: row.scopes || [],
    lastHistoryId: row.last_history_id,
    encryptedTokens: row.encrypted_tokens,
    connectedAt: toIso(row.connected_at),
    updatedAt: toIso(row.updated_at)
  };
}

function rowToOAuthState(row) {
  return {
    id: row.id,
    createdAt: toIso(row.created_at),
    expiresAt: toIso(row.expires_at),
    ...(row.payload || {})
  };
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function toIso(value) {
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

function resolveSsl(databaseUrl) {
  if (process.env.DATABASE_SSL === 'false') return false;
  if (process.env.DATABASE_SSL === 'true') return { rejectUnauthorized: false };

  try {
    const parsed = new URL(databaseUrl);
    if (['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)) return false;
    return { rejectUnauthorized: false };
  } catch {
    return { rejectUnauthorized: false };
  }
}
