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
