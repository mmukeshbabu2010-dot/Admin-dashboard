-- First-party PostgreSQL identity and persistent session storage.
-- Passwords are stored only as scrypt hashes; session IDs are opaque UUIDs.
create table if not exists dashboard_users (
  id uuid primary key,
  email text not null,
  password_hash text not null,
  created_at timestamptz not null default now(),
  disabled_at timestamptz
);
create unique index if not exists dashboard_users_email_unique on dashboard_users(lower(email));

create table if not exists dashboard_sessions (
  id uuid primary key,
  user_id uuid not null references dashboard_users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists dashboard_sessions_user_expiry_idx on dashboard_sessions(user_id, expires_at);
