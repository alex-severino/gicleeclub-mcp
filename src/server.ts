import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { gallerySource, getArtwork, searchArtworks } from "./gallery.js";
import { calculatePrintSize, searchAcademy, searchStudio } from "./vivian.js";
import { checkPrintFile, paperIds, printRequirements, printSizes } from "./print.js";

const modes = ["exact", "fit", "fill"] as const;
const facings = ["auto", "portrait", "landscape"] as const;

export const remoteTools = [
  "search_artworks",
  "get_artwork",
  "calculate_print_size",
  "print_sizes",
  "get_print_requirements",
] as const;

const json = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });

async function result(run: () => Promise<unknown> | unknown) {
  try {
    return json(await run());
  } catch (error) {
    const text = error instanceof Error && error.message ? error.message : "The tool failed.";
    return { isError: true as const, content: [{ type: "text" as const, text }] };
  }
}

function boundedQuery(query: string) {
  const text = query.trim();
  if (!text || text.length > 300) throw new Error("Enter a search of 1–300 characters.");
  return text;
}

export function createServer(desktop: boolean) {
  const server = new McpServer({ name: "giclee-club", version: desktop ? "0.2.0" : "0.3.0" });

  server.registerTool("search_artworks", {
    title: "Search artworks",
    description: "Search the Giclée Club gallery by title, artist, style or words in the description. Uses Vivian's lexical gallery search. Returns CC0 works from the Met and the Art Institute of Chicago, with their source. The catalogue has no master-file pixel sizes. Colour names are not a search field unless they appear in the text.",
    inputSchema: {
      query: z.string().describe("Words such as 'Hokusai wave' or 'Monet'"),
      limit: z.number().int().min(1).max(20).default(5),
    },
  }, async ({ query, limit }) => result(() => ({
    source: gallerySource,
    results: searchArtworks(boundedQuery(query), limit),
  })));

  server.registerTool("get_artwork", {
    title: "Get artwork",
    description: "Get one CC0 gallery work by id, including its museum source. Master-file pixel sizes are not stored.",
    inputSchema: { id: z.string() },
  }, async ({ id }) => result(() => {
    const work = getArtwork(id);
    if (!work) throw new Error(`No open-access artwork with id ${id}.`);
    return work;
  }));

  server.registerTool("calculate_print_size", {
    title: "Calculate print size",
    description: "Vivian's exact print geometry. Returns the maximum print size of an image at a PPI target and, when both print dimensions are given, the effective PPI, required pixels and proportion difference. Use this instead of calculating pixels yourself.",
    inputSchema: {
      widthPx: z.number().int().min(1).max(500_000),
      heightPx: z.number().int().min(1).max(500_000),
      ppi: z.number().min(1).max(4800).nullable().optional().describe("Target PPI. Omit for 300."),
      printWidthMm: z.number().min(1).max(100_000).nullable().optional(),
      printHeightMm: z.number().min(1).max(100_000).nullable().optional(),
    },
  }, async ({ widthPx, heightPx, ppi, printWidthMm, printHeightMm }) => result(() => calculatePrintSize({
    widthPx,
    heightPx,
    ppi: ppi ?? null,
    printWidthMm: printWidthMm ?? null,
    printHeightMm: printHeightMm ?? null,
  })));

  server.registerTool("print_sizes", {
    title: "Print sizes for a pixel size",
    description: "Use the studio preflight geometry to assess A5–A0 for a pixel size. Reports effective PPI, margins or crop, and whether each size meets the studio PPI target. Pass the pixel size from the file. An artwork id cannot supply pixels: the gallery does not store them. Fit keeps the whole image and adds margins. Fill crops. Exact requires the same aspect ratio. This is not print approval.",
    inputSchema: {
      widthPx: z.number().int().min(1).max(500_000),
      heightPx: z.number().int().min(1).max(500_000),
      mode: z.enum(modes).default("fit"),
      orientation: z.enum(facings).default("auto"),
    },
  }, async ({ widthPx, heightPx, mode, orientation }) => result(() => printSizes(widthPx, heightPx, mode, orientation)));

  server.registerTool("get_print_requirements", {
    title: "Studio print requirements",
    description: "Return the versioned studio print requirements used by the preflight engine. Metadata cannot approve a print.",
    inputSchema: {},
  }, async () => result(() => printRequirements()));

  if (desktop) {
    const papers = paperIds();
    server.registerTool("search_academy", {
      title: "Search the Academy",
      description: "Semantic search over the Academy encyclopaedia Vivian uses: Getty AAT scope notes and Met collection notes. For movements, techniques, materials and terms. Not for Giclée Club policy or print production. Embeds the query with Vivian's model and needs OPENAI_API_KEY. Does not call a chat model.",
      inputSchema: {
        query: z.string().describe("A short standalone phrase, such as 'woodblock print'"),
        limit: z.number().int().min(1).max(10).default(5),
      },
    }, async ({ query, limit }) => result(() => searchAcademy(boundedQuery(query), limit)));

    server.registerTool("search_studio_knowledge", {
      title: "Search studio knowledge",
      description: "Hybrid semantic and lexical search over Giclée Club's published studio pages, the same retriever Vivian uses. For file preparation, resolution, papers, inks, colour management, ordering and studio services. Needs OPENAI_API_KEY. Does not call a chat model.",
      inputSchema: {
        query: z.string().describe("A short standalone phrase, such as 'TIFF resolution for an A2 print'"),
        limit: z.number().int().min(1).max(10).default(8),
      },
    }, async ({ query, limit }) => result(() => searchStudio(boundedQuery(query), limit)));

    server.registerTool("check_print_file", {
      title: "Check a print file",
      description: "Run the studio preflight inspector on a local file. It reads metadata only: format, pixels, colour mode, bit depth, ICC profile, layers, paths, masks, extra channels and compression. It does not decode pixels, judge sharpness, or upload the file. The studio requires a flattened RGB 8-bit TIFF; JPEG and PNG fail the format check. Anything other than a clean metadata pass, and every result, still needs human review. Pass a paper size to add the studio geometry for that size.",
      inputSchema: {
        path: z.string().describe("Local path to the print file"),
        paper: z.enum(papers).optional().describe("Target paper size, for example A2"),
        mode: z.enum(modes).default("fit"),
      },
    }, async ({ path, paper, mode }) => result(() => checkPrintFile(path, paper, mode)));
  }

  return server;
}
