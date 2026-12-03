// Copy the pure engine files this remote server deploys. The desktop server keeps reading the live repos.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const projects = resolve(root, "..");
const studio = process.env.GICLEECLUB_ROOT?.trim() || resolve(projects, "gicleeclub");
const app = process.env.GICLEECLUB_APP_ROOT?.trim() || resolve(projects, "gicleeclub-app");
const vendor = resolve(root, "src/vendor");

const files = [
  [app, "src/features/club/gallery.json", "app/src/features/club/gallery.json"],
  [app, "src/features/club/gallery-search.ts", "app/src/features/club/gallery-search.ts"],
  [app, "src/features/vivian/print-size.ts", "app/src/features/vivian/print-size.ts"],
  [studio, "src/lib/pricing.ts", "studio/src/lib/pricing.ts"],
  [studio, "src/lib/preflight/geometry.ts", "studio/src/lib/preflight/geometry.ts"],
  [studio, "src/lib/preflight/requirements.ts", "studio/src/lib/preflight/requirements.ts"],
];

for (const [fromRoot, from, to] of files) {
  const target = resolve(vendor, to);
  mkdirSync(dirname(target), { recursive: true });
  let text = readFileSync(resolve(fromRoot, from), "utf8");
  if (to.endsWith("gallery-search.ts")) {
    text = text.replace(
      'import type { AcademyMatch } from \'../academy/embedding.server\';\nimport type { AcademyRecord } from \'../academy/search\';\n',
      `type AcademyRecord = {
  id: string;
  title: string;
  aliases: string[];
  text: string;
  passageId: string;
  sourceUrl: string;
  sourceName?: string;
  documentId?: string;
  category?: string;
};
type AcademyMatch = { record: AcademyRecord; score: number; lexicalScore?: number };
`,
    );
  }
  writeFileSync(target, text);
}

const sha = (repo) => execFileSync("git", ["-C", repo, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
writeFileSync(resolve(vendor, "SOURCE.json"), JSON.stringify({
  studio: sha(studio),
  app: sha(app),
  files: files.map(([, , to]) => to),
}, null, 2) + "\n");
