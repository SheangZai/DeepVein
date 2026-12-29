CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  view_key TEXT NOT NULL UNIQUE,      -- in the writer's private link
  confirm_key TEXT NOT NULL UNIQUE,   -- only ever sent to the email address
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',      -- optional first name
  body TEXT NOT NULL DEFAULT '',
  audio_type TEXT,                    -- recording lives in R2 under the id
  created_at INTEGER NOT NULL,
  deliver_at INTEGER NOT NULL,
  open_on TEXT NOT NULL,              -- the chosen date, YYYY-MM-DD
  confirm_sent_at INTEGER,
  confirmed_at INTEGER,
  claimed_at INTEGER,
  delivered_at INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT
);
CREATE INDEX messages_due ON messages (deliver_at) WHERE delivered_at IS NULL;
CREATE INDEX messages_unconfirmed ON messages (created_at) WHERE confirm_sent_at IS NULL;
CREATE INDEX messages_email ON messages (email, created_at);
