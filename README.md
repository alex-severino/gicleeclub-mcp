# Giclée Club MCP server

An MCP server that lets an assistant browse Giclée Club's open-access gallery and check whether a local file meets the studio's print rules.

The gallery search, Academy retrieval, studio hybrid search and print-size calculator stay in `gicleeclub-app`. The preflight inspector, checks and geometry stay in `gicleeclub`. This repo only calls them. It does not copy their rules, call Vivian's chat model, or upload artwork.

Design rule: **deterministic checks decide, the assistant explains, and a human reviews the result.** A clean metadata pass is still not print approval.

## Tools

| Tool | Engine | What it does |
|---|---|---|
| `search_artworks` | Vivian gallery search | Lexical search of the CC0 gallery. The same search Vivian uses for works. |
| `get_artwork` | Gallery catalogue | One work, with its museum source. |
| `search_academy` | Vivian academy retrieval | Semantic search of the Getty AAT notes and Met collection notes. Needs `OPENAI_API_KEY`. |
| `search_studio_knowledge` | Vivian hybrid retrieval | Semantic plus lexical search of the published studio pages. Needs `OPENAI_API_KEY`. |
| `calculate_print_size` | Vivian | Maximum print size at a PPI target, and effective PPI when print dimensions are given. |
| `print_sizes` | Studio geometry | A5–A0 for a pixel size, with effective PPI, margins or crop, and whether it meets the studio target. |
| `get_print_requirements` | Studio policy | The versioned preparation rules. |
| `check_print_file` | Studio inspector | Metadata checks on a local file, plus geometry when a paper size is given. |

`search_artworks` is lexical. Hybrid search belongs to `search_studio_knowledge`, which is the collection Vivian ranks with embeddings and exact terms.

Only CC0 works from the Met and the Art Institute of Chicago are returned. The catalogue does not store master-file pixel sizes, so a gallery id cannot answer `print_sizes`. Pass the pixel size from the file.

`check_print_file` reads metadata through the studio inspector. It does not decode pixels, measure sharpness, or fetch a URL. The studio format is a flattened RGB 8-bit TIFF. JPEG and PNG fail that check. Missing ICC profiles, layers, extra channels and low resolution are reported by the engine. `requiresHumanReview` is always true.

## Run it

The server expects the two repositories as siblings of this one (`../gicleeclub` and `../gicleeclub-app`), or paths in the environment.

```bash
npm install
npm run hello
```

`npm run hello` builds the server, starts it, and prints one search, one print size, and two file checks. Exit code 0 means those calls came back from the live engines. `npm test` checks the same path, plus the error cases.

```bash
GICLEECLUB_ROOT=/path/to/gicleeclub \
GICLEECLUB_APP_ROOT=/path/to/gicleeclub-app \
OPENAI_API_KEY=sk-... \
npm start
```

`OPENAI_API_KEY` is only used by `search_academy` and `search_studio_knowledge`. They call the embeddings endpoint directly, with the same model and indexes as Vivian. They do not use the hosted Vivian chat API or its access code.

## Use it in Claude Desktop

Add this to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "giclee-club": {
      "command": "node",
      "args": ["/absolute/path/to/gicleeclub-mcp/bin/run.js"],
      "env": {
        "OPENAI_API_KEY": "",
        "GICLEECLUB_ROOT": "/absolute/path/to/gicleeclub",
        "GICLEECLUB_APP_ROOT": "/absolute/path/to/gicleeclub-app"
      }
    }
  }
}
```

Then ask, for example: "Find Hokusai's wave and tell me which A sizes 4961 × 7016 pixels will support" or "Check /Users/me/art.tif for an A2 print".

## Still separate

A remote HTTP transport, and a Vercel deployment, are not part of this server. The inspector is local because the file stays on this machine.
