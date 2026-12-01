import { setTimeout as wait } from "node:timers/promises";

// Callers can replace pending work while storage is unavailable.
export async function retryPresence(work, delayMs = 1000) {
  let delay = delayMs;
  while (true) {
    try {
      await work();
      return;
    } catch (error) {
      console.warn("Presence synchronization failed; retrying in %d ms: %s", delay, error.message);
      await wait(delay);
      delay = Math.min(delay * 2, 30000);
    }
  }
}
