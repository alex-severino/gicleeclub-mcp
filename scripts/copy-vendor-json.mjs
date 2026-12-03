import { cpSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const from = resolve(root, "src/vendor/app/src/features/club/gallery.json");
const to = resolve(root, "dist/vendor/app/src/features/club/gallery.json");
mkdirSync(dirname(to), { recursive: true });
cpSync(from, to);
