CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  username_key TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX sessions_expiration ON sessions (expires_at);
--> statement-breakpoint
CREATE TABLE login_attempts (
  username_key TEXT PRIMARY KEY,
  time_window INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
