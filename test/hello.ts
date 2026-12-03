// Hello world: start the server, call the tools, and print the answers.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const studio = process.env.GICLEECLUB_ROOT?.trim() || fileURLToPath(new URL("../../gicleeclub/", import.meta.url));
const fixtures = await import(pathToFileURL(join(studio, "src/lib/preflight/test-fixtures.ts")).href) as {
  tiffFixture: (options?: { width?: number; height?: number; bits?: number[]; extras?: number[] }) => { bytes: Uint8Array };
};

const good = join(tmpdir(), "giclee-mcp-hello-good.tif");
const alpha = join(tmpdir(), "giclee-mcp-hello-alpha.tif");
await writeFile(good, fixtures.tiffFixture({ width: 64, height: 48 }).bytes);
await writeFile(alpha, fixtures.tiffFixture({ width: 32, height: 24, bits: [8, 8, 8, 8], extras: [2] }).bytes);

const client = new Client({ name: "hello", version: "0" });
const transport = new StdioClientTransport({ command: process.execPath, args: ["bin/run.js"], stderr: "inherit" });

type Finding = { id: string; state: string; value: string };
type Size = { id: string; orientation: string; meetsResolution: boolean; effectivePpi: number | null };
type Body = {
  results?: { id: string; title: string; artist: string; date: string; creditLine: string; licence: string }[];
  sizes?: Size[];
  result?: { maximum?: { widthMm: number; heightMm: number }; sentences?: string[] };
  requirements?: { version: string; format: string; targetPpi: number };
  status?: string;
  requiresHumanReview?: boolean;
  findings?: Finding[];
  print?: { orientations: Size[] } | null;
  review?: string;
};

function say(text = "") {
  console.log(text);
}

async function call(name: string, args: Record<string, unknown>) {
  const response = await client.callTool({ name, arguments: args }) as { isError?: boolean; content?: { text?: string }[] };
  const text = response.content?.[0]?.text ?? "";
  if (response.isError) throw new Error(`${name} failed: ${text}`);
  return JSON.parse(text) as Body;
}

function finding(body: Body, id: string) {
  const item = body.findings?.find((row) => row.id === id);
  assert.ok(item, `missing finding ${id}`);
  return item;
}

try {
  await client.connect(transport);
  const names = (await client.listTools()).tools.map((tool) => tool.name);
  say("Giclée Club MCP");
  say(`Server is up. Tools: ${names.join(", ")}`);

  const search = await call("search_artworks", { query: "hokusai wave", limit: 1 });
  const work = search.results?.[0];
  assert.equal(work?.title, "Under the Wave off Kanagawa");
  assert.equal(work?.id, "artic-24645");
  assert.equal(work?.licence, "CC0");
  say("");
  say('search_artworks "hokusai wave"');
  say(`  ${work?.title}`);
  say(`  ${work?.artist}, ${work?.date}`);
  say(`  ${work?.creditLine}`);
  say(`  id ${work?.id}, ${work?.licence}`);

  const sizes = await call("print_sizes", { widthPx: 4961, heightPx: 7016, mode: "fit" });
  const a2 = sizes.sizes?.find((size) => size.id === "A2" && size.orientation === "portrait");
  assert.equal(a2?.meetsResolution, true);
  say("");
  say("print_sizes 4961 × 7016 px, A2 portrait");
  say(`  ${a2?.effectivePpi?.toFixed(1)} PPI, meets the studio target`);

  const calculated = await call("calculate_print_size", { widthPx: 4961, heightPx: 7016 });
  const maximum = calculated.result?.maximum;
  assert.ok(maximum && Math.abs(maximum.widthMm - 420) < 1 && Math.abs(maximum.heightMm - 594) < 1);
  say("");
  say("calculate_print_size, Vivian's calculator, 300 PPI");
  say(`  maximum ${maximum?.widthMm} × ${maximum?.heightMm} mm`);

  const rules = await call("get_print_requirements", {});
  assert.equal(rules.requirements?.format, "TIFF");
  say("");
  say(`get_print_requirements ${rules.requirements?.version}`);
  say(`  ${rules.requirements?.format}, ${rules.requirements?.targetPpi} PPI`);

  const checked = await call("check_print_file", { path: good, paper: "A2", mode: "fit" });
  assert.equal(checked.status, "warn");
  assert.equal(checked.requiresHumanReview, true);
  assert.equal(finding(checked, "format").state, "pass");
  assert.equal(finding(checked, "icc").state, "warn");
  say("");
  say("check_print_file, 64 × 48 TIFF, A2");
  say(`  status ${checked.status}; format ${finding(checked, "format").state}; ICC profile ${finding(checked, "icc").state}`);
  say(`  ${checked.review}`);

  const failed = await call("check_print_file", { path: alpha, paper: "A1", mode: "fit" });
  assert.equal(failed.status, "fail");
  assert.equal(finding(failed, "extra-channels").state, "fail");
  const low = failed.print?.orientations.find((size) => size.orientation === "portrait");
  assert.equal(low?.meetsResolution, false);
  say("");
  say("check_print_file, TIFF with an extra channel, A1");
  say(`  status ${failed.status}; extra channel ${finding(failed, "extra-channels").state}; ${low?.effectivePpi?.toFixed(1)} PPI`);

  say("");
  say("Hello world passed. Gallery search, print size, and preflight all answered.");
} finally {
  await client.close();
}
