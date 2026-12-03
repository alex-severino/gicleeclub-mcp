#!/usr/bin/env node
// Relays stdio to the server with the flags Node needs to load the engine TypeScript in place.
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const entry = resolve(dirname(fileURLToPath(import.meta.url)), "../dist/index.js");
const child = spawn(process.execPath, [
  "--experimental-strip-types",
  "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
  entry,
], { stdio: ["pipe", "pipe", "inherit"] });

process.stdin.pipe(child.stdin);
child.stdout.pipe(process.stdout);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}

child.on("exit", (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});
