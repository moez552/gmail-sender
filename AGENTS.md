# Agent Instructions

This repo is only a Gmail OAuth credential vault.

Use `src/gmail-vault.js` to list connected accounts or create an authenticated Gmail API client. Do not add custom email API endpoints, campaign logic, lead tracking, reply syncing, or email workflow code to this repo.

Storage can be local JSON or Postgres/Supabase. Use `DATABASE_URL` when the team needs shared hosted storage.

When operating Gmail accounts through Supabase-backed storage, follow `skills/gmail-supabase-operator/SKILL.md`.

For any Gmail operation:

1. If the user explicitly names a connected Gmail address or account id, use that account.
2. If the user does not name an account, run `npm run gmail:accounts` and ask the user which account to use before doing the operation.
3. Do not guess or silently default to any connected account.
4. Never print, copy, expose, or send refresh tokens, encrypted token payloads, `.env` secrets, `DATABASE_URL`, Postgres row payloads, or `data/sdr-db.json` contents.
5. Keep Gmail API calls server-side through the official Gmail API client.

Minimal usage:

```js
import { getGmailClientForAccount } from './src/gmail-vault.js';

const { account, gmail } = await getGmailClientForAccount('<selected-account-email-or-id>');
```

## Daily Task: Warm Up Loop

When the user asks for the `warm up loop`, follow `agents/warm-up-loop.md`.

The warm-up loop is instruction-only. Do not add campaign logic, send endpoints, scheduled code, templates, or persistent email workflow code to this repo.

The agent must write each email and reply fresh at sending time. If the participating Gmail accounts are not explicitly named, first run `npm run gmail:accounts` and ask the user which connected accounts should participate.
