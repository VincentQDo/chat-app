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
const databasePort = readPort("DATABASE_PORT", 8000);

if (live && new Set([clientPort, apiPort, databasePort]).size !== 3) {
  throw new Error("CLIENT_PORT, API_PORT, and DATABASE_PORT must be different.");
}
if (temporary && !live) throw new Error("--temp-db requires --live.");
const tempDb = temporary ? await mkdtemp(join(tmpdir(), "banterbox-db-")) : undefined;
const clientUrl = `http://${host}:${clientPort}`;
const apiUrl = `http://${host}:${apiPort}`;
const databaseUrl = `http://${host}:${databasePort}`;
const apiKey = process.env.API_KEY || "local-chat-dev";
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

async function waitFor(url, { headers } = {}) {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    const signal = AbortSignal.any([shutdownSignal.signal, AbortSignal.timeout(2000)]);
    try {
      const response = await fetch(url, { headers, signal });
      await response.body?.cancel();
      if (response.ok) return;
    } catch {
      // Services may take a moment to start listening.
    }
    await delay(250, undefined, { signal: shutdownSignal.signal });
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function seedDatabase() {
  const response = await fetch(`${databaseUrl}/messages`, {
    method: "POST",
    headers: { "x-api-key": apiKey, "Content-Type": "application/json" },
    signal: shutdownSignal.signal,
    body: JSON.stringify({
      messageId: "local-welcome",
      roomId: "global",
      userId: localUsers[1].id,
      authorDisplayName: localUsers[1].displayName,
      content: "Welcome to the local chat.",
    }),
  });
  await response.body?.cancel();
  if (!response.ok) throw new Error("Could not seed the temporary database.");
}

process.on("SIGINT", () => void stop(0));
process.on("SIGTERM", () => void stop(0));

try {
  await Promise.all([
    checkPort("Client", clientPort),
    ...(live ? [checkPort("API", apiPort), checkPort("Database", databasePort)] : []),
  ]);
  if (stopping) throw shutdownSignal.signal.reason;
  if (live) {
    const localService = { HOST: host, API_KEY: apiKey };
    const dbDir = tempDb ?? (process.env.DB_DIR && resolve(root, process.env.DB_DIR));
    run("database", "database", ["--watch", "app.js"], {
      ...localService,
      PORT: String(databasePort),
      ...(dbDir && { DB_DIR: dbDir }),
    });
    await waitFor(`${databaseUrl}/health`, { headers: { "x-api-key": apiKey } });
    if (temporary) await seedDatabase();
    run("api", "api", ["--watch", "src/app.js"], {
      ...localService,
      AUTH_PROVIDER: "guest",
      PORT: String(apiPort),
      DB_URL: databaseUrl,
      CLIENT_ORIGIN: `${clientUrl},http://localhost:${clientPort}`,
    });
    await waitFor(`${apiUrl}/health`);
  }

  run("client", "client", ["node_modules/next/dist/bin/next", "dev", "--hostname", host, "--port", String(clientPort)], {
    NEXT_PUBLIC_CLIENT_MODE: live ? "live" : "mock",
    NEXT_PUBLIC_API_URL: apiUrl,
  });
  await waitFor(`${clientUrl}/chat/global`);
  console.log(`[dev] Ready at ${clientUrl}/chat/global (${live ? "local auth" : "mock"})`);
} catch (error) {
  if (!stopping) {
    console.error(`[dev] ${error.message}`);
    await stop(1);
  }
}
