import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const esbuild = require("esbuild");

console.log("Bundling the remote MCP function");
await esbuild.build({
  absWorkingDir: root,
  entryPoints: ["src/vercel.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: "api/mcp.js",
  plugins: [{
    name: "typescript-js-specifier",
    setup(build) {
      build.onResolve({ filter: /^\..*\.js$/ }, (args) => {
        const candidate = resolve(args.resolveDir, args.path.slice(0, -3) + ".ts");
        if (existsSync(candidate)) return { path: candidate };
      });
    },
  }],
});
