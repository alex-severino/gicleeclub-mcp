// Hello world for the remote connector: start HTTP, then call the tools.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const port = 8787;
const url = new URL(`http://127.0.0.1:${port}/mcp`);
const child = spawn(process.execPath, ["dist/remote.js"], { stdio: ["ignore", "pipe", "inherit"] });

let logs = "";
const ready = new Promise<void>((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`Remote server did not start.\n${logs}`)), 8000);
  child.stdout?.on("data", (chunk: Buffer) => {
    logs += chunk.toString();
    if (logs.includes("Remote MCP listening")) {
      clearTimeout(timer);
      resolve();
    }
  });
  child.once("exit", (code) => {
    clearTimeout(timer);
    reject(new Error(`Remote server exited ${code}.\n${logs}`));
  });
});

type Body = {
  results?: { id?: string; title?: string; licence?: string }[];
  sizes?: { id: string; orientation: string; meetsResolution: boolean; effectivePpi: number | null }[];
  result?: { maximum?: { widthMm: number; heightMm: number } };
  requirements?: { format?: string; version?: string };
};

async function call(client: Client, name: string, args: Record<string, unknown>) {
  const response = await client.callTool({ name, arguments: args }) as { isError?: boolean; content?: { text?: string }[] };
  const text = response.content?.[0]?.text ?? "";
  if (response.isError) throw new Error(`${name} failed: ${text}`);
  return JSON.parse(text) as Body;
}

try {
  await ready;
  const health = await fetch(url);
  const status = await health.json() as { tools?: string[] };
  assert.deepEqual(status.tools, [
    "search_artworks",
    "get_artwork",
    "calculate_print_size",
    "print_sizes",
    "get_print_requirements",
  ]);

  const client = new Client({ name: "hello-remote", version: "0" });
  const transport = new StreamableHTTPClientTransport(url);
  await client.connect(transport);
  try {
    const names = (await client.listTools()).tools.map((tool) => tool.name).sort();
    assert.deepEqual(names, [...status.tools].sort());

    const search = await call(client, "search_artworks", { query: "hokusai wave", limit: 1 });
    assert.equal(search.results?.[0]?.title, "Under the Wave off Kanagawa");
    assert.equal(search.results?.[0]?.id, "artic-24645");
    assert.equal(search.results?.[0]?.licence, "CC0");

    const sizes = await call(client, "print_sizes", { widthPx: 4961, heightPx: 7016, mode: "fit" });
    const a2 = sizes.sizes?.find((size) => size.id === "A2" && size.orientation === "portrait");
    assert.equal(a2?.meetsResolution, true);

    const calculated = await call(client, "calculate_print_size", { widthPx: 4961, heightPx: 7016 });
    const widthMm = calculated.result?.maximum?.widthMm;
    const heightMm = calculated.result?.maximum?.heightMm;
    assert.ok(widthMm != null && Math.abs(widthMm - 420) < 1);
    assert.ok(heightMm != null && Math.abs(heightMm - 594) < 1);

    const rules = await call(client, "get_print_requirements", {});
    assert.equal(rules.requirements?.format, "TIFF");

    console.log("Remote MCP");
    console.log(`GET /mcp tools: ${status.tools?.join(", ")}`);
    console.log(`search_artworks "hokusai wave" → ${search.results?.[0]?.title} (${search.results?.[0]?.id})`);
    console.log(`print_sizes A2 portrait → ${a2?.effectivePpi?.toFixed(1)} PPI, meets target`);
    console.log(`calculate_print_size → ${widthMm} × ${heightMm} mm`);
    console.log(`get_print_requirements → ${rules.requirements?.format}, ${rules.requirements?.version}`);
    console.log("Remote hello world passed.");
  } finally {
    await client.close();
  }
} finally {
  child.kill("SIGTERM");
}
