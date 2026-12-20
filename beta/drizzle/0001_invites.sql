CREATE TABLE beta_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX beta_sessions_expiry ON beta_sessions (expires_at);
--> statement-breakpoint
CREATE TABLE beta_daily_usage (
  day TEXT PRIMARY KEY NOT NULL,
  requests INTEGER NOT NULL
);
