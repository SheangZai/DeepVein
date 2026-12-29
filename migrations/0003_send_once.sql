-- A random code from the page, so that retrying a dropped request can't save a letter twice.
ALTER TABLE messages ADD COLUMN once TEXT;
CREATE UNIQUE INDEX messages_once ON messages (once) WHERE once IS NOT NULL;
