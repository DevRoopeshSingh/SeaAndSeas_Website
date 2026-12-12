CREATE TABLE IF NOT EXISTS admin_users (
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 username TEXT UNIQUE NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('superintendent_admin','crewing_officer','auditor')),
 status TEXT NOT NULL CHECK(status IN ('active','disabled')) DEFAULT 'active',
 password_hash TEXT NOT NULL,
 force_password_change INTEGER NOT NULL DEFAULT 0,
 password_changed_at TEXT,
 last_login_at TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 created_by TEXT
);
CREATE INDEX IF NOT EXISTS admin_users_role_status ON admin_users(role, status);
