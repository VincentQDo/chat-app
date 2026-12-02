-- One insert on this view commits both records or rolls back both records.
CREATE VIEW message_with_sender_status AS
SELECT m.*, s.status, s.updatedAt
FROM messages AS m
JOIN message_status AS s ON s.messageId = m.messageId AND s.userId = m.userId;

CREATE TRIGGER insert_message_with_sender_status
INSTEAD OF INSERT ON message_with_sender_status
BEGIN
  INSERT INTO messages(messageId, roomId, userId, authorDisplayName, content, contentType, createdAt, editedAt, isDeleted)
  VALUES(NEW.messageId, NEW.roomId, NEW.userId, NEW.authorDisplayName, NEW.content, NEW.contentType,
         NEW.createdAt, NEW.editedAt, NEW.isDeleted);
  INSERT INTO message_status(messageId, userId, status, updatedAt)
  VALUES(NEW.messageId, NEW.userId, NEW.status, NEW.updatedAt);
END;
