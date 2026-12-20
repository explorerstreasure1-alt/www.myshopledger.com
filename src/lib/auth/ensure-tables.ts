import { pool } from "@/db";

/**
 * Kimlik doğrulama tablolarını idempotent kurar (drizzle-kit gerektirmez;
 * src/lib/data.ts içindeki ensureMusteriTables deseniyle aynı yaklaşım).
 * Neon veya yerel Postgres — ilk auth kullanımında tablolar yoksa oluşturulur,
 * varsa dokunulmaz. Mevcut iş tabloları (kayitlar, ayarlar, musteriler...) etkilenmez.
 */
const AUTH_DDL = `
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  ad text not null,
  soyad text not null,
  telefon text not null default '',
  email text not null unique,
  password_hash text not null,
  gizli_nesne text not null default '',
  anne_adi_son_iki text not null default '',
  telefon_son_dort text not null default '',
  email_verified boolean not null default false,
  role varchar(20) not null default 'user',
  plan varchar(20) not null default 'free',
  status varchar(20) not null default 'active',
  locked_until timestamp,
  failed_login_attempts integer not null default 0,
  last_login_at timestamp,
  created_at timestamp not null default now(),
  updated_at timestamp not null default now()
);

create table if not exists user_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token text not null unique,
  expires_at timestamp not null,
  created_at timestamp not null default now(),
  user_agent text not null default '',
  ip_address text not null default ''
);

create table if not exists email_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token text not null unique,
  expires_at timestamp not null,
  created_at timestamp not null default now(),
  verified_at timestamp
);

create table if not exists recovery_pins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  pin_hash text not null,
  attempts integer not null default 0,
  locked_until timestamp,
  created_at timestamp not null default now(),
  updated_at timestamp not null default now()
);

create table if not exists password_reset_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token text not null unique,
  expires_at timestamp not null,
  used boolean not null default false,
  created_at timestamp not null default now(),
  source_admin_recovery_token_id uuid
);

create table if not exists admin_recovery_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token text not null unique,
  expires_at timestamp not null,
  used boolean not null default false,
  created_by_admin boolean not null default false,
  created_at timestamp not null default now()
);

create table if not exists login_attempts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  ip_address text not null default '',
  user_agent text not null default '',
  success boolean not null,
  reason text not null default '',
  created_at timestamp not null default now()
);

create table if not exists account_lockouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  reason text not null,
  locked_at timestamp not null default now(),
  locked_until timestamp not null,
  unlocked_at timestamp,
  unlocked_by_admin boolean not null default false
);

create table if not exists security_audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete set null,
  action text not null,
  details text not null default '',
  ip_address text not null default '',
  created_at timestamp not null default now()
);

-- Performans indeksleri
create index if not exists users_email_idx on users(email);
create index if not exists user_sessions_user_id_idx on user_sessions(user_id);
create index if not exists user_sessions_token_idx on user_sessions(token);
create index if not exists user_sessions_expires_at_idx on user_sessions(expires_at);
create index if not exists email_verifications_user_id_idx on email_verifications(user_id);
create index if not exists email_verifications_token_idx on email_verifications(token);
create index if not exists recovery_pins_user_id_idx on recovery_pins(user_id);
create index if not exists password_reset_tokens_user_id_idx on password_reset_tokens(user_id);
create index if not exists admin_recovery_tokens_user_id_idx on admin_recovery_tokens(user_id);
create index if not exists login_attempts_email_idx on login_attempts(email);
create index if not exists login_attempts_created_at_idx on login_attempts(created_at);
create index if not exists account_lockouts_user_id_idx on account_lockouts(user_id);
create index if not exists security_audit_logs_user_id_idx on security_audit_logs(user_id);

-- Eski kurulumları yeni kolonlarla eşitle (idempotent)
alter table users add column if not exists role varchar(20) not null default 'user';
alter table users add column if not exists last_login_at timestamp;
alter table password_reset_tokens add column if not exists source_admin_recovery_token_id uuid;
`;

let ensured: Promise<void> | null = null;

/** Tabloları güvence altına alır. Aynı süreçte yalnızca bir kez çalışır. */
export function ensureAuthTables(): Promise<void> {
  if (!pool) return Promise.resolve();
  ensured ??= pool
    .query(AUTH_DDL)
    .then(() => undefined)
    .catch((err) => {
      // Hata durumunda bir sonraki denemede tekrar çalışsın
      ensured = null;
      throw err;
    });
  return ensured;
}