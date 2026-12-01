// Only the author and the reader synchronize per-reader receipt details.
export function deliverReads(io, roomId, reader, rows) {
  const byAuthor = new Map();
  const saved = [];
  for (const { authorId, ...fields } of rows) {
    const receipt = { ...fields, displayName: reader.displayName };
    saved.push(receipt);
    if (authorId !== reader.id) {
      if (!byAuthor.has(authorId)) byAuthor.set(authorId, []);
      byAuthor.get(authorId).push(receipt);
    }
  }
  if (saved.length) byAuthor.set(reader.id, saved);
  for (const [id, statuses] of byAuthor) {
    io.to(`guest:${id}`).emit("read", { roomId, success: { statuses } });
  }
  return saved;
}
