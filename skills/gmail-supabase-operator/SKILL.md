---
name: gmail-supabase-operator
description: "Use this skill when an agent must use the repo's Supabase-backed Gmail vault to operate connected Gmail accounts: list/select accounts, create authenticated Gmail API clients, send emails, inspect inboxes, check for replies, or reply in existing threads. This skill applies when DATABASE_URL points to Supabase/Postgres and Gmail credentials must stay server-side and encrypted."
---

# Gmail Supabase Operator

## Core Rule

Use `src/gmail-vault.js` as the only credential access layer.

Do not query Supabase for `encrypted_tokens`, do not print token payloads, do not copy `DATABASE_URL`, and do not expose `.env` values. Supabase stores the encrypted Gmail refresh tokens; the vault helper loads the account, decrypts the token with `TOKEN_ENCRYPTION_KEY`, and returns an official Gmail API client.

## Account Selection

If the user names a Gmail address or stored account id, use that account. If not, list accounts and ask the user which one to use:

```bash
npm run gmail:accounts
```

Never guess a sender. Never silently default to the newest account.

## Environment

Run Gmail operations from this repo with these env vars available:

```text
DATABASE_URL
DATABASE_POOL_MAX
GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET
TOKEN_ENCRYPTION_KEY
APP_BASE_URL
SESSION_SECRET
```

For production/team use, `DATABASE_URL` should be the Supabase transaction pooler URL. If `DATABASE_URL` is not set, the vault falls back to local JSON and will not reflect shared team connections.

## Create A Gmail Client

Use the selected email or account id:

```js
import { getGmailClientForAccount } from './src/gmail-vault.js';

const { account, gmail } = await getGmailClientForAccount('sender@gmail.com');
```

The returned `account` is safe public metadata. The returned `gmail` object is the official Gmail API client authenticated as that account.

## Send Email

Compose MIME at send time. Use URL-safe base64 for `raw`.

```js
import { getGmailClientForAccount } from './src/gmail-vault.js';

function base64url(value) {
  return Buffer.from(value)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function buildMessage({ from, to, subject, text }) {
  return [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    text
  ].join('\r\n');
}

const { account, gmail } = await getGmailClientForAccount('sender@gmail.com');
const raw = base64url(
  buildMessage({
    from: account.email,
    to: 'recipient@example.com',
    subject: 'Subject line',
    text: 'Message body'
  })
);

const result = await gmail.users.messages.send({
  userId: 'me',
  requestBody: { raw }
});

console.log({
  from: account.email,
  messageId: result.data.id,
  threadId: result.data.threadId
});
```

Report only metadata: sender, recipient, subject, Gmail message id, thread id, and status. Do not report tokens or raw database rows.

## Check For Replies

Prefer Gmail search queries over storing reply state in this repo. Use the selected account and the Gmail API.

Common query patterns:

```text
in:inbox newer_than:7d
in:inbox newer_than:7d -from:me
subject:"Original subject" newer_than:30d
rfc822msgid:<message-id@example.com>
```

List recent inbound messages:

```js
import { getGmailClientForAccount } from './src/gmail-vault.js';

const { account, gmail } = await getGmailClientForAccount('sender@gmail.com');
const listed = await gmail.users.messages.list({
  userId: 'me',
  q: 'in:inbox newer_than:7d -from:me',
  maxResults: 10
});

const messages = [];
for (const item of listed.data.messages || []) {
  const message = await gmail.users.messages.get({
    userId: 'me',
    id: item.id,
    format: 'metadata',
    metadataHeaders: ['From', 'To', 'Subject', 'Date', 'Message-ID', 'In-Reply-To', 'References']
  });
  const headers = Object.fromEntries(
    (message.data.payload?.headers || []).map((header) => [
      header.name.toLowerCase(),
      header.value
    ])
  );
  messages.push({
    id: message.data.id,
    threadId: message.data.threadId,
    from: headers.from,
    to: headers.to,
    subject: headers.subject,
    date: headers.date,
    snippet: message.data.snippet
  });
}

console.log({ account: account.email, count: messages.length, messages });
```

When the user asks whether a contacted person replied, search by subject, recipient address, thread id, or date window. If the needed original subject or recipient is missing, ask for it.

## Move Spam To Inbox And Mark Read

This requires the connected account to have `https://www.googleapis.com/auth/gmail.modify`.

Use Gmail labels through `users.messages.modify`:

- Move a message out of spam: remove `SPAM` and add `INBOX`.
- Mark a message as read: remove `UNREAD`.

```js
import { getGmailClientForAccount } from './src/gmail-vault.js';

const { account, gmail } = await getGmailClientForAccount('recipient@gmail.com');

await gmail.users.messages.modify({
  userId: 'me',
  id: messageId,
  requestBody: {
    addLabelIds: ['INBOX'],
    removeLabelIds: ['SPAM', 'UNREAD']
  }
});

console.log({
  account: account.email,
  messageId,
  movedToInbox: true,
  markedRead: true
});
```

If this returns an insufficient permissions error, the Gmail account still has an old refresh token. Ask the user to reconnect that account through the connect UI after the app has been deployed with the `gmail.modify` scope.

## Reply To A Thread

Reply in the original Gmail thread when a thread id is known. Include `threadId` in the send request and set normal reply headers if available from the original message.

```js
const raw = base64url(
  [
    `From: ${account.email}`,
    `To: ${recipient}`,
    `Subject: Re: ${subject.replace(/^re:\s*/i, '')}`,
    originalMessageId ? `In-Reply-To: ${originalMessageId}` : '',
    originalMessageId ? `References: ${originalMessageId}` : '',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    replyText
  ].filter(Boolean).join('\r\n')
);

await gmail.users.messages.send({
  userId: 'me',
  requestBody: {
    raw,
    threadId
  }
});
```

## Operational Guardrails

- Keep Gmail API calls server-side.
- Use only connected accounts returned by `npm run gmail:accounts`.
- Ask for account selection when the user does not name one.
- Write email bodies fresh for the specific request.
- Keep volume low and human-directed; do not add campaign code, custom endpoints, templates, schedulers, or lead tracking to this repo.
- If Gmail returns auth errors, tell the user to reconnect that Gmail account through the connect UI.
- If Supabase connection fails, check `DATABASE_URL`, `DATABASE_POOL_MAX`, and whether the Vercel/local environment has the same `TOKEN_ENCRYPTION_KEY` used when accounts were connected.
