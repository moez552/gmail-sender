# SDR Gmail Vault

This repo is only a Gmail OAuth credential vault.

It shows a single Gmail connect button, stores refresh tokens encrypted at rest, and exposes a small helper that backend agents can use to create an authenticated Gmail API client.

## What Stays Here

- Browser OAuth flow:
  - `GET /`
  - `GET /connect/:token`
  - `POST /gmail/connect`
  - `GET /oauth/google/callback`
- One-button connect UI. The app does not ask for owner name or contact email.
- Encrypted account storage in either local JSON or Postgres/Supabase.
- Temporary OAuth state storage during the connect flow.
- `src/gmail-vault.js`, which returns an authenticated Gmail API client for a connected account.

This repo does not implement campaign logic, sending workflows, reply processing, lead tracking, or custom email API endpoints.

## Setup

```bash
npm install
cp .env.example .env
```

Configure `.env` with:

```text
APP_BASE_URL=http://localhost:3100
PORT=3100
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
SESSION_SECRET=...
TOKEN_ENCRYPTION_KEY=...
CONNECT_INVITE_TOKEN=...
DATABASE_URL=...
```

Google OAuth redirect URI:

```text
http://localhost:3100/oauth/google/callback
```

Required Gmail scopes:

```text
https://www.googleapis.com/auth/gmail.send
https://www.googleapis.com/auth/gmail.readonly
https://www.googleapis.com/auth/gmail.modify
```

`gmail.modify` is required to change Gmail labels, including removing `SPAM`,
adding `INBOX`, and removing `UNREAD` to mark messages as read. After this
scope changes, each existing Gmail account must reconnect through the connect
page before the stored refresh token can use the new permission.

Run:

```bash
npm run doctor
npm run dev
```

Connect page:

```text
http://localhost:3100/connect/<CONNECT_INVITE_TOKEN>
```

## Use From An Agent

List connected accounts:

```bash
npm run gmail:accounts
```

Use a selected account in backend code:

```js
import { getGmailClientForAccount } from './src/gmail-vault.js';

const { account, gmail } = await getGmailClientForAccount('moez.zhioua@gmail.com');

const result = await gmail.users.messages.list({
  userId: 'me',
  q: 'newer_than:7d',
  maxResults: 10
});
```

The helper accepts either the Gmail address or the stored account id.

## Agent Rule

When a request involves Gmail and the user did not explicitly name which connected Gmail account to use, the agent must first list connected accounts and ask the user to select one. Do not guess. Do not default to the most recent account. Do not expose refresh tokens or encrypted token payloads.

## Storage

By default, local development stores connections in `data/sdr-db.json`, which is ignored by Git and should contain only:

```json
{
  "version": 1,
  "gmailAccounts": [],
  "oauthStates": []
}
```

`gmailAccounts` stores connected account metadata plus encrypted Gmail refresh tokens. `oauthStates` stores short-lived OAuth state records while a connection is in progress. Keep all Gmail API work server-side.

For shared team access, set `DATABASE_URL` to a hosted Postgres connection string. Supabase works well with Vercel when you use the transaction pooler URL. When `DATABASE_URL` is present, the app creates the needed tables automatically using the schema in `migrations/001_gmail_vault.sql`.

To migrate accounts already connected in local JSON storage:

```bash
npm run storage:migrate
```

Keep the same `TOKEN_ENCRYPTION_KEY` everywhere. If that key changes, saved Gmail refresh tokens cannot be decrypted and the accounts must be connected again.

## Vercel + Supabase

Deploy this repo to Vercel and set these environment variables in the Vercel project:

```text
APP_BASE_URL=https://your-vercel-domain.vercel.app
NODE_ENV=production
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
SESSION_SECRET=...
TOKEN_ENCRYPTION_KEY=...
CONNECT_INVITE_TOKEN=...
DATABASE_URL=...
DATABASE_POOL_MAX=5
```

Add this Google OAuth redirect URI in Google Cloud:

```text
https://your-vercel-domain.vercel.app/oauth/google/callback
```

The included `vercel.json` routes all app traffic to the Express handler in `api/index.js`.
