// Smoke test: start the server over stdio, list tools and call each one.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import sharp from "sharp";

const good = "/tmp/good.jpg", blank = "/tmp/blank.png";
await sharp({ create: { width: 7016, height: 4961, channels: 3, background: "#336699" } })
  .composite([{ input: Buffer.from(`<svg width="7016" height="4961"><circle cx="3500" cy="2400" r="1500" fill="#e8b04b"/></svg>`) }])
  .withIccProfile("srgb").jpeg().toFile(good);
await sharp({ create: { width: 800, height: 600, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0.5 } } }).png().toFile(blank);

const client = new Client({ name: "smoke", version: "0" });
await client.connect(new StdioClientTransport({ command: "node", args: ["dist/index.js"] }));
console.log("tools:", (await client.listTools()).tools.map((t) => t.name).join(", "));
const show = async (name: string, args: any) => {
  const r: any = await client.callTool({ name, arguments: args });
  console.log(`\n# ${name} ${JSON.stringify(args)}\n${r.content[0].text.slice(0, 900)}`);
};
await show("search_artworks", { query: "blue sea", limit: 2 });
await show("print_sizes", { id: "met-great-wave" });
await show("check_print_file", { path: good, paper: "A2" });
await show("check_print_file", { path: blank, paper: "A1" });
await client.close();
