#!/usr/bin/env node
// Local MCP server. Vivian retrieves. The studio inspector reads the file on this machine.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadGallery } from "./gallery.js";
import { loadPrint } from "./print.js";
import { createServer } from "./server.js";
import { loadRetrieval } from "./vivian.js";

await loadGallery();
await loadPrint();
await loadRetrieval();

const server = createServer(true);
await server.connect(new StdioServerTransport());
