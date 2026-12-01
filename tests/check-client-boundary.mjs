import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const client = fileURLToPath(new URL("../client/", import.meta.url));
const requireClient = createRequire(new URL("../client/package.json", import.meta.url));
const { createBuilder } = await import(pathToFileURL(requireClient.resolve("vite")));
const sentinel = "private-api-build-check.invalid";
process.chdir(client);
process.env.CHAT_MODE = "live";
process.env.CHAT_API_URL = `https://${sentinel}`;

let browserModules = 0;
const builder = await createBuilder({
  plugins: [{
    name: "check-browser-modules",
    applyToEnvironment: environment => environment.config.consumer === "client",
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        for (const id of Object.keys(chunk.modules)) {
          const normalized = id.replaceAll("\\", "/");
          assert(!/\/node_modules\/(socket\.io-client|engine\.io-client)\//.test(normalized), `Backend transport in browser chunk: ${id}`);
          browserModules++;
        }
      }
    },
  }],
});
await builder.buildApp();
assert(browserModules > 0, "Expected to inspect the browser module graph");

let assets = 0;
async function checkAssets(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await checkAssets(path);
    else if (entry.isFile()) {
      assert(!(await readFile(path)).includes(sentinel), `Private runtime URL in browser asset ${entry.name}`);
      assets++;
    }
  }
}
await checkAssets(join(client, ".svelte-kit/output/client"));
assert(assets > 0, "Expected production browser assets");

const fixture = await mkdtemp(join(tmpdir(), "banterbox-import-boundary-"));
async function put(name, body) {
  const path = join(fixture, name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, body);
}

try {
  // An isolated compile failure verifies the import rule independently of data serialization.
  const modules = join(fixture, "node_modules");
  await mkdir(modules);
  // Kit writes node_modules/$app and Vite writes .vite-temp. Keep both local to this fixture.
  for (const name of await readdir(join(client, "node_modules"))) {
    if (name.startsWith(".") || name === "$app") continue;
    await symlink(join(client, "node_modules", name), join(modules, name), "dir");
  }
  await put("package.json", JSON.stringify({ name: "boundary-check", type: "module", private: true }));
  await put("vite.config.js", 'import { sveltekit } from "@sveltejs/kit/vite";\nexport default { plugins: [sveltekit()] };\n');
  await put("src/app.html", '<!doctype html><html lang="en"><head>%sveltekit.head%</head><body><div>%sveltekit.body%</div></body></html>');
  await put("src/lib/boundary-only.server.ts", 'export const privateValue = "test-only";');
  await put("src/routes/+page.svelte", '<script>import { privateValue } from "../lib/boundary-only.server";</script><p>{privateValue}</p>');
  await put("check-import.mjs", `
    import { createBuilder } from 'vite';
    import { writeSync } from 'node:fs';
    try {
      await (await createBuilder()).buildApp();
    } catch (error) {
      writeSync(2, String(error));
      process.exitCode = 1;
    }`);
  await assert.rejects(run(process.execPath, ["check-import.mjs"], { cwd: fixture }), error => {
    const output = `${error.stdout}\n${error.stderr}`;
    if (/boundary-only\.server/.test(output) && output.includes("server_only_import")) return true;
    throw new Error(`Unexpected failure in the server-only import check:\n${output}`);
  });
  console.log(`Checked ${assets} browser assets and ${browserModules} bundled modules. Verified SvelteKit rejects a server-only import.`);
} finally {
  await rm(fixture, { recursive: true, force: true });
}
