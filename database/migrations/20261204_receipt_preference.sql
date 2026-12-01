ALTER TABLE users ADD COLUMN sendReadReceipts INTEGER NOT NULL DEFAULT 1 CHECK(sendReadReceipts IN (0, 1));
