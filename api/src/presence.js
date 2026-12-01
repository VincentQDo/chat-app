// One API process owns the Socket.IO rooms. Every tab contributes one connection.
export function createPresence(persist, changed, grace = 3000) {
  const guests = new Map();
  const writes = new Map();

  function transition(user, online) {
    const write = (writes.get(user.id) ?? Promise.resolve()).then(async () => {
      await persist(user.id, online);
      await changed(user, online);
    }).catch(error => console.error("Presence update failed", error.message));
    writes.set(user.id, write);
    write.finally(() => { if (writes.get(user.id) === write) writes.delete(user.id); });
  }

  return {
    online: id => guests.has(id),
    connect(user) {
      let entry = guests.get(user.id);
      if (!entry) {
        entry = { count: 0 };
        guests.set(user.id, entry);
        transition(user, true);
      }
      clearTimeout(entry.timer);
      entry.count++;
      return () => {
        if (--entry.count) return;
        entry.timer = setTimeout(() => {
          guests.delete(user.id);
          transition(user, false);
        }, grace);
      };
    }
  };
}
