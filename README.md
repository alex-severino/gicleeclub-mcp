# Giclée Club MCP server

An MCP server that lets an assistant browse Giclée Club's open-access gallery and check whether a local file meets the studio's print rules.

The gallery search, Academy retrieval, studio hybrid search and print-size calculator stay in `gicleeclub-app`. The preflight inspector, checks and geometry stay in `gicleeclub`. The desktop server reads those repos directly. The remote server deploys a snapshot of the gallery search, the print-size calculator, and the studio geometry. Neither server calls Vivian's chat model or uploads artwork.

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

## Hello world

Install once, from this directory. The desktop hello reads the engine repos beside this one (`../gicleeclub` and `../gicleeclub-app`), or the paths in `GICLEECLUB_ROOT` and `GICLEECLUB_APP_ROOT`.

```bash
npm install
```

There are two hellos. Each one starts the server, calls the tools, and exits 0 when the answers come back.

### On this computer

The full server, including the file check. It talks to the assistant over stdio, the way Claude Desktop does.

```bash
npm run hello
```

The last line is `Hello world passed. Gallery search, print size, and preflight all answered.`

Along the way it prints Hokusai's *Under the Wave off Kanagawa* (`artic-24645`, CC0), A2 at 300.0 PPI, a maximum print of 420 × 594 mm, the studio rule `TIFF, 300 PPI`, a small TIFF that warns for a missing ICC profile, and a TIFF with an extra channel that fails at 1.4 PPI on A1.

`npm test` checks that same path, plus a missing file, an unreadable file, and that Academy and studio search ask for `OPENAI_API_KEY` before they embed anything.

Leave the server running for Claude Desktop with:

```bash
GICLEECLUB_ROOT=/path/to/gicleeclub \
GICLEECLUB_APP_ROOT=/path/to/gicleeclub-app \
OPENAI_API_KEY=sk-... \
npm start
```

`OPENAI_API_KEY` is only used by `search_academy` and `search_studio_knowledge`. They call the embeddings endpoint directly, with the same model and indexes as Vivian. They do not use the hosted Vivian chat API or its access code.

### Over HTTP

The public half: gallery search, Vivian's print-size calculator, and the studio size rules. No file path, and no embedding calls, so the address cannot spend the OpenAI key or take an upload.

```bash
npm run hello:remote
```

The last line is `Remote hello world passed.`

It prints the five tools from `GET /mcp`, the same Hokusai record, A2 at 300.0 PPI, 420 × 594 mm, and `TIFF, 2026-11-16`. The script starts the server on `http://127.0.0.1:8787/mcp` and stops it when the calls finish.

`npm run sync-engines` refreshes the copies in `src/vendor` from the two engine repos. `src/vendor/SOURCE.json` records the commits those copies came from. Vercel builds `api/mcp.js` from them. The connector URL is `https://<deployment>/mcp`.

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

## Where each tool runs

| | Desktop `npm run hello` | Remote `npm run hello:remote` |
|---|---|---|
| Gallery search and one artwork | yes | yes |
| Print size and studio requirements | yes | yes |
| File check | yes, the TIFF stays on this machine | no |
| Academy and studio hybrid search | yes, with `OPENAI_API_KEY` | no |

`check_print_file` stays on the desktop server because the inspector has to sit beside the file.
