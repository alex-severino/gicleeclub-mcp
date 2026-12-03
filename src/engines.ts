// Loads the two engines from their own repositories. Nothing here copies their rules.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function repository(envName: string, sibling: string, marker: string) {
  const configured = process.env[envName]?.trim();
  const root = resolve(configured || resolve(repoRoot, "..", sibling));
  const markerPath = resolve(root, marker);
  if (!existsSync(markerPath)) {
    throw new Error(`${envName} should point at the ${sibling} repository. Looked for ${markerPath}.`);
  }
  return root;
}

export function studioRoot() {
  return repository("GICLEECLUB_ROOT", "gicleeclub", "src/lib/preflight/inspect.ts");
}

export function appRoot() {
  return repository("GICLEECLUB_APP_ROOT", "gicleeclub-app", "src/features/club/gallery.json");
}

async function load<T>(root: string, relativePath: string): Promise<T> {
  const file = resolve(root, relativePath);
  if (!existsSync(file)) throw new Error(`Missing ${file}.`);
  return import(pathToFileURL(file).href) as Promise<T>;
}

export function loadStudio<T>(relativePath: string) {
  return load<T>(studioRoot(), relativePath);
}

export function loadApp<T>(relativePath: string) {
  return load<T>(appRoot(), relativePath);
}

export async function readAppJson<T>(relativePath: string): Promise<T> {
  const file = resolve(appRoot(), relativePath);
  if (!existsSync(file)) throw new Error(`Missing ${file}.`);
  return JSON.parse(await readFile(file, "utf8")) as T;
}
