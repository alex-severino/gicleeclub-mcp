// Starts the server and calls the tools that do not embed a query.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const studio = process.env.GICLEECLUB_ROOT?.trim() || fileURLToPath(new URL("../../gicleeclub/", import.meta.url));
const fixtures = await import(pathToFileURL(join(studio, "src/lib/preflight/test-fixtures.ts")).href) as {
  tiffFixture: (options?: { width?: number; height?: number; bits?: number[]; extras?: number[]; resolution?: { x: [number, number]; y?: [number, number]; unit: number } }) => { bytes: Uint8Array };
};

const directory = tmpdir();
const good = join(directory, "giclee-mcp-good.tif");
const alpha = join(directory, "giclee-mcp-alpha.tif");
const junk = join(directory, "giclee-mcp-junk.bin");
await writeFile(good, fixtures.tiffFixture({
  width: 64,
  height: 48,
  resolution: { x: [300, 1], y: [300, 1], unit: 2 },
}).bytes);
await writeFile(alpha, fixtures.tiffFixture({ width: 32, height: 24, bits: [8, 8, 8, 8], extras: [2] }).bytes);
await writeFile(junk, Buffer.from("not an image"));

const client = new Client({ name: "smoke", version: "0" });
const transport = new StdioClientTransport({ command: process.execPath, args: ["bin/run.js"], stderr: "inherit" });

type ToolBody = {
  results?: { id?: string; title?: string; licence?: string; masterPixels?: null; source?: string }[];
  status?: string;
  requiresHumanReview?: boolean;
  pixelsDecoded?: boolean;
  findings?: { id: string; state: string }[];
  print?: { orientations: { id: string; orientation: string; meetsResolution: boolean; effectivePpi: number | null }[] } | null;
  sizes?: { id: string; orientation: string; meetsResolution: boolean; effectivePpi: number | null }[];
  compatible?: { id: string; orientation: string }[];
  result?: { maximum?: { widthMm: number; heightMm: number } };
  requirements?: { version?: string; format?: string };
  licence?: string;
  masterPixels?: null;
  id?: string;
};

async function call(name: string, args: Record<string, unknown>) {
  const response = await client.callTool({ name, arguments: args }) as { isError?: boolean; content?: { text?: string }[] };
  const text = response.content?.[0]?.text ?? "";
  return { isError: response.isError === true, text, body: response.isError ? null : JSON.parse(text) as ToolBody };
}

try {
  await client.connect(transport);
  const names = (await client.listTools()).tools.map((tool) => tool.name).sort();
  assert.deepEqual(names, [
    "calculate_print_size",
    "check_print_file",
    "get_artwork",
    "get_print_requirements",
    "print_sizes",
    "search_academy",
    "search_artworks",
    "search_studio_knowledge",
  ]);

  const search = await call("search_artworks", { query: "hokusai wave", limit: 2 });
  assert.equal(search.isError, false);
  assert.equal(search.body?.results?.[0]?.title, "Under the Wave off Kanagawa");
  assert.equal(search.body?.results?.[0]?.id, "artic-24645");
  assert.equal(search.body?.results?.[0]?.licence, "CC0");
  assert.equal(search.body?.results?.[0]?.masterPixels, null);
  assert.equal(search.body?.results?.[0]?.source, "artic");

  const artwork = await call("get_artwork", { id: "artic-24645" });
  assert.equal(artwork.body?.id, "artic-24645");
  assert.equal(artwork.body?.licence, "CC0");
  assert.equal(artwork.body?.masterPixels, null);
  const missing = await call("get_artwork", { id: "met-great-wave" });
  assert.equal(missing.isError, true);
  const blankQuery = await call("search_artworks", { query: "   " });
  assert.equal(blankQuery.isError, true);

  const sizes = await call("print_sizes", { widthPx: 4961, heightPx: 7016, mode: "fit" });
  const a2 = sizes.body?.sizes?.find((size) => size.id === "A2" && size.orientation === "portrait");
  const a0 = sizes.body?.sizes?.find((size) => size.id === "A0" && size.orientation === "portrait");
  assert.equal(a2?.meetsResolution, true);
  assert.ok(a2?.effectivePpi != null && a2.effectivePpi >= 299 && a2.effectivePpi <= 301);
  assert.equal(a0?.meetsResolution, false);
  assert.ok(sizes.body?.compatible?.some((size) => size.id === "A2" && size.orientation === "portrait"));

  const calculated = await call("calculate_print_size", { widthPx: 4961, heightPx: 7016 });
  const widthMm = calculated.body?.result?.maximum?.widthMm;
  const heightMm = calculated.body?.result?.maximum?.heightMm;
  assert.ok(widthMm != null && Math.abs(widthMm - 420) < 1);
  assert.ok(heightMm != null && Math.abs(heightMm - 594) < 1);

  const requirements = await call("get_print_requirements", {});
  assert.equal(requirements.body?.requirements?.format, "TIFF");
  assert.ok(requirements.body?.requirements?.version);

  const checked = await call("check_print_file", { path: good, paper: "A2", mode: "fit" });
  assert.equal(checked.body?.pixelsDecoded, false);
  assert.equal(checked.body?.requiresHumanReview, true);
  assert.equal(checked.body?.findings?.find((finding) => finding.id === "format")?.state, "pass");
  assert.equal(checked.body?.findings?.find((finding) => finding.id === "icc")?.state, "warn");
  assert.equal(checked.body?.status, "warn");
  assert.equal(checked.body?.print?.orientations.find((size) => size.orientation === "portrait")?.meetsResolution, false);

  const failed = await call("check_print_file", { path: alpha, paper: "A1", mode: "fit" });
  assert.equal(failed.body?.status, "fail");
  assert.equal(failed.body?.findings?.find((finding) => finding.id === "extra-channels")?.state, "fail");
  assert.equal(failed.body?.findings?.find((finding) => finding.id === "icc")?.state, "warn");
  const a1 = failed.body?.print?.orientations.find((size) => size.orientation === "portrait");
  assert.equal(a1?.meetsResolution, false);
  assert.ok(a1?.effectivePpi != null && a1.effectivePpi < 50);

  const unread = await call("check_print_file", { path: junk });
  assert.equal(unread.isError, true);
  assert.match(unread.text, /not supported locally/);
  const absent = await call("check_print_file", { path: join(directory, "giclee-mcp-missing.tif") });
  assert.equal(absent.isError, true);
  if (!process.env.OPENAI_API_KEY?.trim()) {
    const academy = await call("search_academy", { query: "impressionism" });
    const studioSearch = await call("search_studio_knowledge", { query: "print resolution" });
    assert.equal(academy.isError, true);
    assert.equal(studioSearch.isError, true);
    assert.match(academy.text, /OPENAI_API_KEY/);
    assert.match(studioSearch.text, /OPENAI_API_KEY/);
  }

  console.log(`search ${search.body?.results?.[0]?.title} (${search.body?.results?.[0]?.id})`);
  console.log(`A2 portrait ${a2?.effectivePpi} PPI, meets target: ${a2?.meetsResolution}`);
  console.log(`good file ${checked.body?.status}, alpha file ${failed.body?.status}`);
} finally {
  await client.close();
}
