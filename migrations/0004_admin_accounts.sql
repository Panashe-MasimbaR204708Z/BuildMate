-- Admin accounts: users, invitations, recovery codes, audit trail, and account-aware sessions.

CREATE TABLE admin_users (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  email                TEXT NOT NULL UNIQUE,        -- stored lower-case
  password_hash        TEXT NOT NULL,               -- pbkdf2-sha256$iterations$salt$hash
  role                 TEXT NOT NULL CHECK (role IN ('owner', 'admin')),
  disabled             INTEGER NOT NULL DEFAULT 0,
  failed_attempts      INTEGER NOT NULL DEFAULT 0,
  locked_until         TEXT,
  totp_secret_sealed   TEXT,                        -- AES-GCM sealed with AUTH_SECRET
  totp_enabled         INTEGER NOT NULL DEFAULT 0,
  totp_last_step       INTEGER NOT NULL DEFAULT 0,  -- blocks reuse of a code
  password_changed_at  TEXT,
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at        TEXT
);

-- An invitation is bound to one email address and works once. Only a hash of the token is stored.
CREATE TABLE admin_invites (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  email       TEXT NOT NULL,
  token_hash  TEXT NOT NULL UNIQUE,
  role        TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin')),
  created_by  INTEGER REFERENCES admin_users (id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at  TEXT NOT NULL,
  used_at     TEXT
);

CREATE TABLE admin_recovery_codes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES admin_users (id) ON DELETE CASCADE,
  code_hash  TEXT NOT NULL,
  used_at    TEXT
);

CREATE INDEX idx_recovery_user ON admin_recovery_codes (user_id);

CREATE TABLE admin_audit (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  at       TEXT NOT NULL DEFAULT (datetime('now')),
  user_id  INTEGER,
  email    TEXT,
  event    TEXT NOT NULL,
  detail   TEXT
);

CREATE INDEX idx_audit_user ON admin_audit (user_id, id);

-- Sessions now belong to a user, or to nobody (the one-click demo session).
-- `stage` is 'mfa' between a correct password and a correct two-factor code.
ALTER TABLE admin_sessions ADD COLUMN user_id INTEGER REFERENCES admin_users (id) ON DELETE CASCADE;
ALTER TABLE admin_sessions ADD COLUMN stage TEXT NOT NULL DEFAULT 'active';
ALTER TABLE admin_sessions ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;

CREATE INDEX idx_sessions_user ON admin_sessions (user_id);
