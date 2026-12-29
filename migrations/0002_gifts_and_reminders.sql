-- A gift is a message with to_email set. It is delivered once paid_at is set.
ALTER TABLE messages ADD COLUMN remind INTEGER NOT NULL DEFAULT 0;
ALTER TABLE messages ADD COLUMN confirm_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE messages ADD COLUMN to_email TEXT;
ALTER TABLE messages ADD COLUMN from_name TEXT NOT NULL DEFAULT '';
ALTER TABLE messages ADD COLUMN amount INTEGER;      -- in sen
ALTER TABLE messages ADD COLUMN bill_id TEXT;        -- at Billplz
ALTER TABLE messages ADD COLUMN bill_url TEXT;
ALTER TABLE messages ADD COLUMN paid_at INTEGER;
CREATE UNIQUE INDEX messages_bill ON messages (bill_id) WHERE bill_id IS NOT NULL;

-- People who ticked "remind me" and then confirmed their address.
CREATE TABLE reminders (
  email TEXT PRIMARY KEY,
  stop_key TEXT NOT NULL UNIQUE,
  added_at INTEGER NOT NULL
);
