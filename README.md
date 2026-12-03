# Giclée Club MCP server

An MCP server that lets AI assistants (Claude, ChatGPT and others) browse Giclée Club's open-access artworks and check whether a file is ready to print.

Design rule: **deterministic checks decide, the assistant explains, and a human reviews anything that isn't a clean pass.**

## Tools

| Tool | What it does |
|---|---|
| `search_artworks` | Search open-access artworks by title, artist, style, colour or mood |
| `get_artwork` | Full details for one artwork, with its source collection |
| `print_sizes` | A4 to A0, with effective PPI at each size, graded excellent (300+), acceptable (200+) or too low |
| `check_print_file` | Preflight a file: format, resolution at a paper size, aspect ratio, ICC profile, colour space, bit depth, transparency, blank files |

Only open-access works are exposed until artists' permission is confirmed.

## Run it

```bash
npm install
npm run build
npm test          # starts the server and calls every tool
```

By default it uses a small demo fixture of open-access museum works (Met, Art Institute of Chicago). The pixel sizes in the fixture are placeholders. To use the live gallery API:

```bash
GALLERY_API_URL=https://your-gallery-api.vercel.app npm start
```

Adjust `fromApi()` in `src/gallery.ts` to match the API's field names.

## Use it in Claude Desktop

Add this to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "giclee-club": {
      "command": "node",
      "args": ["/absolute/path/to/giclee-mcp/dist/index.js"],
      "env": { "GALLERY_API_URL": "" }
    }
  }
}
```

Then ask, for example: "Find me a blue Japanese print and tell me the largest size I can print it at" or "Check /Users/me/art.tif for an A2 print".

## Next steps

- Connect the live gallery API and real master file sizes.
- Reuse Vivian's hybrid search behind `search_artworks`.
- Add a remote (HTTP) transport and deploy on Vercel.
