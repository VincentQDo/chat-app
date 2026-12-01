-- rebuild-referenced-table
-- Guests participate in rooms through the same durable user ID as other users.
-- SQLite requires a table rebuild to make the legacy email column optional.
CREATE TABLE users_with_guests (
    userId TEXT PRIMARY KEY,
    email TEXT UNIQUE CHECK(email LIKE '%@%'),
    isGuest INTEGER NOT NULL DEFAULT 0 CHECK(isGuest IN (0, 1)),
    displayName TEXT NOT NULL CHECK(
        length(displayName) <= 50 AND
        (length(displayName) > 0 OR (isGuest = 1 AND length(CAST(displayName AS BLOB)) > 0))
    ),
    photoURL TEXT,
    isOnline BOOLEAN DEFAULT FALSE,
    lastSeen INTEGER CHECK(lastSeen IS NULL OR lastSeen > 0),
    createdAt INTEGER NOT NULL CHECK(createdAt > 0),
    updatedAt INTEGER NOT NULL CHECK(updatedAt >= createdAt),
    CHECK((isGuest = 1 AND email IS NULL) OR (isGuest = 0 AND email IS NOT NULL))
);
INSERT INTO users_with_guests (userId, email, displayName, photoURL, isOnline, lastSeen, createdAt, updatedAt)
SELECT userId, email, displayName, photoURL, isOnline, lastSeen, createdAt, updatedAt FROM users;

DROP TABLE users;
ALTER TABLE users_with_guests RENAME TO users;
CREATE INDEX idx_users_display_name ON users(displayName);
CREATE INDEX idx_users_online ON users(isOnline) WHERE isOnline = TRUE;
CREATE INDEX idx_users_last_seen ON users(lastSeen);
CREATE TRIGGER update_users_timestamp AFTER UPDATE OF email, displayName, photoURL, isOnline, lastSeen ON users
BEGIN
    UPDATE users SET updatedAt = MAX(NEW.updatedAt, unixepoch() * 1000) WHERE userId = NEW.userId;
END;

INSERT INTO users (userId, isGuest, displayName, createdAt, updatedAt)
SELECT user_id, 1, display_name, unixepoch() * 1000, unixepoch() * 1000 FROM guest_sessions WHERE true
ON CONFLICT(userId) DO NOTHING;

CREATE TRIGGER create_guest_profile AFTER INSERT ON guest_sessions
BEGIN
    INSERT INTO users (userId, isGuest, displayName, createdAt, updatedAt)
    VALUES (NEW.user_id, 1, NEW.display_name, unixepoch() * 1000, unixepoch() * 1000);
END;

-- Keep participant/author identities for history after a guest leaves. Drop unused profiles.
CREATE INDEX idx_messages_user ON messages(userId);
CREATE TRIGGER retire_unused_guest AFTER DELETE ON guest_sessions
BEGIN
    DELETE FROM users WHERE userId = OLD.user_id AND isGuest = 1
      AND NOT EXISTS (SELECT 1 FROM room_members WHERE userId = OLD.user_id)
      AND NOT EXISTS (SELECT 1 FROM messages WHERE userId = OLD.user_id)
      AND NOT EXISTS (SELECT 1 FROM message_status WHERE userId = OLD.user_id)
      AND NOT EXISTS (SELECT 1 FROM rooms WHERE createdBy = OLD.user_id);
END;

CREATE TABLE direct_conversations (
    firstUserId TEXT NOT NULL REFERENCES users(userId),
    secondUserId TEXT NOT NULL REFERENCES users(userId),
    roomId TEXT NOT NULL UNIQUE REFERENCES rooms(roomId) ON DELETE CASCADE,
    PRIMARY KEY (firstUserId, secondUserId),
    CHECK(firstUserId < secondUserId)
);

-- One statement creates the pair, room and both memberships atomically.
CREATE TRIGGER initialize_direct_room AFTER INSERT ON direct_conversations
BEGIN
    INSERT INTO rooms (roomId, name, isPrivate, createdAt, updatedAt)
    VALUES (NEW.roomId, 'Direct message', TRUE, unixepoch() * 1000, unixepoch() * 1000);
    INSERT INTO room_members (roomId, userId, joinedAt) VALUES
        (NEW.roomId, NEW.firstUserId, unixepoch() * 1000),
        (NEW.roomId, NEW.secondUserId, unixepoch() * 1000);
END;

CREATE INDEX idx_room_members_user_room ON room_members(userId, roomId);
