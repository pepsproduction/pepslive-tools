CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  challenge_passed_until INTEGER NOT NULL DEFAULT 0,
  revoked_at INTEGER
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  intake_request_id TEXT NOT NULL UNIQUE,
  display_ref TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  job_type TEXT NOT NULL DEFAULT '',
  event_date TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL CHECK (state IN ('open', 'closed')) DEFAULT 'open',
  topic_state TEXT NOT NULL CHECK (topic_state IN ('pending', 'ready', 'uncertain', 'failed')) DEFAULT 'pending',
  telegram_chat_id TEXT,
  telegram_thread_id INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  closed_at INTEGER
);

CREATE TABLE IF NOT EXISTS session_conversations (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (session_id, conversation_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender TEXT NOT NULL CHECK (sender IN ('customer', 'team', 'system')),
  text TEXT NOT NULL,
  client_message_id TEXT,
  telegram_message_id INTEGER,
  delivery_state TEXT NOT NULL CHECK (delivery_state IN ('queued', 'sending', 'sent', 'failed', 'uncertain')) DEFAULT 'sent',
  created_at INTEGER NOT NULL,
  UNIQUE (conversation_id, client_message_id)
);

CREATE TABLE IF NOT EXISTS telegram_updates (
  update_id INTEGER PRIMARY KEY,
  processing_state TEXT NOT NULL DEFAULT 'received',
  received_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  message_id INTEGER REFERENCES messages(id) ON DELETE CASCADE,
  operation TEXT NOT NULL CHECK (operation IN ('ensure_topic', 'send_customer_message', 'send_team_message')),
  state TEXT NOT NULL CHECK (state IN ('pending', 'processing', 'sent', 'uncertain', 'failed')) DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL,
  lease_until INTEGER,
  last_error_code TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS recovery_tokens (
  token_hash TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  hit_count INTEGER NOT NULL,
  PRIMARY KEY (bucket_key, window_start)
);

CREATE INDEX IF NOT EXISTS idx_session_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_conversation_update ON conversations(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id, id);
CREATE INDEX IF NOT EXISTS idx_outbox_due ON outbox(state, next_attempt_at, id);
CREATE INDEX IF NOT EXISTS idx_recovery_expiry ON recovery_tokens(expires_at);

INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('availability', 'away', unixepoch());
