#!/usr/bin/env node
// Giclée Club MCP server: lets an AI assistant browse open-access artworks and check print files.
// Design rule: deterministic checks decide, the assistant explains, a human reviews anything that isn't a clean pass.
import { readFile } from "node:fs/promises";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { searchArtworks, getArtwork, usingLiveApi } from "./gallery.js";
import { printSizes, preflight, PAPER_MM, type Paper } from "./print.js";

const server = new McpServer({ name: "giclee-club", version: "0.1.0" });
const papers = Object.keys(PAPER_MM) as [Paper, ...Paper[]];
const json = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });

server.registerTool("search_artworks", {
  title: "Search artworks",
  description: "Search the Giclée Club gallery of open-access artworks by title, artist, style, colour or mood. Returns artworks with their source.",
  inputSchema: { query: z.string().describe("Words like 'blue Japanese sea' or 'Monet'"), limit: z.number().int().min(1).max(20).default(5) },
}, async ({ query, limit }) => json({ results: await searchArtworks(query, limit), source: usingLiveApi ? "live gallery API" : "demo fixture" }));

server.registerTool("get_artwork", {
  title: "Get artwork",
  description: "Get the full details of one artwork by id, including its source collection and master file size.",
  inputSchema: { id: z.string() },
}, async ({ id }) => {
  const w = await getArtwork(id);
  return w ? json(w) : { isError: true, content: [{ type: "text" as const, text: `No open-access artwork with id ${id}.` }] };
});

server.registerTool("print_sizes", {
  title: "Print sizes for an artwork",
  description: "List A-series print sizes (A4 to A0) with the effective PPI an artwork reaches at each, graded excellent (300+), acceptable (200+) or too low.",
  inputSchema: { id: z.string() },
}, async ({ id }) => {
  const w = await getArtwork(id);
  if (!w) return { isError: true, content: [{ type: "text" as const, text: `No open-access artwork with id ${id}.` }] };
  return json({ artwork: w.title, masterPx: `${w.widthPx} x ${w.heightPx}`, sample: w.sample ?? false, sizes: printSizes(w.widthPx, w.heightPx) });
});

server.registerTool("check_print_file", {
  title: "Check a print file",
  description: "Run deterministic preflight checks on an artwork file before printing: format, resolution at a paper size, aspect ratio, ICC profile, colour space, bit depth, transparency and blank files. Returns pass, warn or fail per check. Anything other than a clean pass should go to human review.",
  inputSchema: {
    path: z.string().optional().describe("Local file path"),
    url: z.string().url().optional().describe("Public URL of the file"),
    paper: z.enum(papers).optional().describe("Target paper size, e.g. A2"),
  },
}, async ({ path, url, paper }) => {
  if (!path && !url) return { isError: true, content: [{ type: "text" as const, text: "Give either a path or a url." }] };
  const buf = path ? await readFile(path) : Buffer.from(await (await fetch(url!)).arrayBuffer());
  return json(await preflight(buf, paper));
});

await server.connect(new StdioServerTransport());
