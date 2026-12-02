import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { localUsers } from "../api/src/auth/local-provider.js";

const root = fileURLToPath(new URL("../", import.meta.url));
try {
  process.loadEnvFile(join(root, ".env"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const args = new Set(process.argv.slice(2));
const live = args.has("--live");
const temporary = args.has("--temp-db");
const host = "127.0.0.1";
const clientPort = readPort("CLIENT_PORT", 3000);
const apiPort = readPort("API_PORT", 8080);


if (live && clientPort === apiPort) {
  throw new Error("CLIENT_PORT and API_PORT must be different.");
}
if (temporary && !live) throw new Error("--temp-db requires --live.");
const tempDb = temporary ? await mkdtemp(join(tmpdir(), "banterbox-db-")) : undefined;
const clientUrl = `http://${host}:${clientPort}`;
const apiUrl = `http://${host}:${apiPort}`;
const children = [];
const shutdownSignal = new AbortController();
let stopping = false;

function readPort(key, fallback) {
  const port = Number(process.env[key] || fallback);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`${key} must be a valid port.`);
  return port;
}

function checkPort(name, port) {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.on("error", (error) => reject(new Error(`${name} port ${port} is unavailable (${error.code}).`)));
    probe.listen(port, host, () => probe.close(() => resolve()));
  });
}

function run(name, cwd, options, env) {
  const child = spawn(process.execPath, options, {
    cwd: resolve(root, cwd),
    detached: process.platform !== "win32",
    env: { ...process.env, NODE_ENV: "development", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const exited = new Promise((done) => {
    child.on("error", (error) => {
      console.error(`[${name}] ${error.message}`);
      done();
      void stop(1);
    });
    child.on("exit", (code) => {
      done();
      if (!stopping) {
        console.error(`[${name}] exited (${code ?? "signal"})`);
        void stop(1);
      }
    });
  });

  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on("line", (line) => console.log(`[${name}] ${line}`));
  }
  children.push({ child, exited });
}

function signal(child, event) {
  if (!child.pid) return;
  try {
    if (process.platform === "win32") child.kill(event);
    else process.kill(-child.pid, event);
  } catch (error) {
    if (error.code !== "ESRCH") console.error(error.message);
  }
}

async function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  shutdownSignal.abort();
  for (const { child } of children) signal(child, "SIGTERM");
  const force = setTimeout(() => {
    for (const { child } of children) signal(child, "SIGKILL");
  }, 3000);
  await Promise.all(children.map(({ exited }) => exited));
  clearTimeout(force);
  if (tempDb) await rm(tempDb, { recursive: true, force: true });
}

async function waitFor(url) {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    const signal = AbortSignal.any([shutdownSignal.signal, AbortSignal.timeout(2000)]);
    try {
      const response = await fetch(url, { signal });
      await response.body?.cancel();
      if (response.ok) return;
    } catch {
      // Services may take a moment to start listening.
    }
    await delay(250, undefined, { signal: shutdownSignal.signal });
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function seedTemporaryDatabase() {
  process.env.DB_DIR = tempDb;
  const { default: db, initializeDatabase } = await import("../api/src/storage/database.js");
  const { addMessage } = await import("../api/src/storage/messages.js");
  try {
    await initializeDatabase();
    const saved = await addMessage({
      messageId: "local-welcome", roomId: "global", userId: localUsers[1].id,
      authorDisplayName: localUsers[1].displayName, content: "Welcome to the local chat.",
    });
    if (!saved) throw new Error("Could not seed the temporary database.");
  } finally {
    await new Promise((resolve, reject) => db.close(error => error ? reject(error) : resolve()));
  }
}

process.on("SIGINT", () => void stop(0));
process.on("SIGTERM", () => void stop(0));

try {
  await Promise.all([
    checkPort("Client", clientPort),
    ...(live ? [checkPort("API", apiPort)] : []),
  ]);
  if (stopping) throw shutdownSignal.signal.reason;
  if (live) {
    if (temporary) await seedTemporaryDatabase();
    run("api", "api", ["--watch", "src/app.js"], {
      HOST: host,
      DB_DIR: resolve(root, process.env.DB_DIR || "database/data"),
      AUTH_PROVIDER: "guest",
      PORT: String(apiPort),
      CLIENT_ORIGIN: `${clientUrl},http://localhost:${clientPort}`,
    });
    await waitFor(`${apiUrl}/health`);
  }

  run("client", "client", ["node_modules/vite/bin/vite.js", "dev", "--host", host, "--port", String(clientPort), "--strictPort"], {
    CHAT_MODE: live ? "live" : "mock",
    CHAT_API_URL: apiUrl,
  });
  await waitFor(`${clientUrl}/chat/global`);
  console.log(`[dev] Ready at ${clientUrl}/chat/global (${live ? "live" : "mock"})`);
} catch (error) {
  if (!stopping) {
    console.error(`[dev] ${error.message}`);
    await stop(1);
  }
}
