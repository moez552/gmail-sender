# Warm Up Loop

Daily agent task for internal Gmail account warm-up using connected accounts from this vault.

This is an instruction file only. Do not add campaign logic, send endpoints, scheduled code, templates, or persistent email workflow code to this repo.

## Purpose

Use connected Gmail accounts to exchange small, natural internal messages with each other. The agent must send, verify the message is visible to the recipient account, read it from the recipient side, and send a natural reply.

## Account Selection

1. Run `npm run gmail:accounts`.
2. If the user did not explicitly name the participating Gmail accounts, ask which accounts should participate.
3. Use only active connected accounts selected by the user.
4. Require at least two accounts.
5. Never expose refresh tokens, encrypted token payloads, `.env` secrets, or raw `data/sdr-db.json` contents.

## Daily Process

1. Choose a low-volume rotation.
   - For two accounts, send one message in one direction and one reply back.
   - For three or more accounts, pair accounts so each selected account sends at most one initial message unless the user explicitly asks for more.
   - Avoid repeating the exact same sender-recipient pair every day when multiple accounts are available.

2. Write email content at send time.
   - The agent must write every subject and body fresh when the task runs.
   - Do not use stored templates.
   - Do not reuse yesterday's wording.
   - Keep messages short, specific, and human.
   - Prefer benign work topics: workflow notes, internal automation ideas, project updates, scheduling, quick questions, or follow-up on a small task.
   - Avoid spammy sales language, links, tracking pixels, attachments, bulk-mail formatting, and identical signatures across all accounts.

3. Send the initial email.
   - Use `src/gmail-vault.js` to get the Gmail API client for the selected sender.
   - Send through the official Gmail API only.
   - Keep the message one-to-one unless the user explicitly asks otherwise.

4. Verify delivery and read from the recipient side.
   - Use the recipient account's Gmail API client to search for the message by sender, subject, and recent time window.
   - Fetch the matching message or thread from the recipient account.
   - Treat successful fetch and content review as the agent reading the email.
   - If the message has the `SPAM` label and the account has `gmail.modify`, move it to the inbox by removing `SPAM` and adding `INBOX`.
   - If the message has the `UNREAD` label and the account has `gmail.modify`, mark it read by removing `UNREAD`.
   - Do not fake opens, fake clicks, or claim Gmail read/unread state changed unless the Gmail API operation succeeded.

5. Reply from the recipient account.
   - The agent must write the reply fresh at send time.
   - Reply naturally and contextually to the initial message.
   - Prefer a short one-paragraph reply.
   - Send the reply in the same Gmail thread when thread headers are available.

6. Report the outcome.
   - Summarize sender, recipient, subject, Gmail message id, thread id, delivery verification, and reply status.
   - Do not include full email bodies unless the user asks.

## Guardrails

- This loop is for internal connected accounts only, not external prospects or leads.
- Do not use it to send bulk outreach.
- Do not use it to simulate engagement with real leads.
- Do not add tracking pixels or click links for artificial engagement.
- Keep volume low and content varied.
- If any selected account is missing, inactive, or has insufficient scopes, stop and report the issue.
