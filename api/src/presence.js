import { retryPresence } from "./presence-sync.js";

// One API process owns the Socket.IO rooms. Every tab contributes one connection.
export function createPresence(persist, changed, grace = 3000, retryDelay = 1000) {
  const guests = new Map();
  const pending = new Map();

  function transition(user, online) {
    const previous = pending.get(user.id);
    if (previous) {
      previous.online = online;
      return;
    }
    const state = { online };
    pending.set(user.id, state);
    void retryPresence(async () => {
      while (true) {
        const target = state.online;
        await persist(user.id, target);
        if (state.online !== target) continue;
        await changed(user, target);
        if (state.online === target) {
          pending.delete(user.id);
          return;
        }
      }
    }, retryDelay);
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
