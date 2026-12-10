ALTER TABLE conversations ADD COLUMN topic_deleted_at INTEGER;
ALTER TABLE conversations ADD COLUMN telegram_checked_at INTEGER NOT NULL DEFAULT 0;
