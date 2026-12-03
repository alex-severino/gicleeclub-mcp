// Vivian's retrieval and print-size calculator. Ranking and arithmetic stay in gicleeclub-app.
// Academy and studio search embed the query with Vivian's model. They do not call her chat model.
import { loadApp, readAppJson } from "./engines.js";

type Passage = {
  id: string;
  title: string;
  text: string;
  passageId: string;
  sourceUrl: string;
  sourceName?: string;
};

type Match = { record: Passage; score: number; lexicalScore?: number; fused?: number };

type SemanticSearch = (vector: number[], limit?: number, minimumSimilarity?: number) => Match[];

type AcademyIndex = {
  attribution: string;
  license: string;
  licenseUrl: string;
  search: SemanticSearch;
};

type StudioIndex = {
  search: SemanticSearch;
  lexical: (query: string) => { record: Passage; score: number }[];
  hybrid: (
    query: string,
    signal: AbortSignal,
    search: {
      embed: (input: string[], signal: AbortSignal) => Promise<number[][]>;
      semantic: SemanticSearch;
      lexical: StudioIndex["lexical"];
      limit: number;
      minimumSimilarity: number;
    },
  ) => Promise<Match[]>;
};

type Calculator = (input: {
  widthPx: number;
  heightPx: number;
  ppi?: number | null;
  printWidthMm?: number | null;
  printHeightMm?: number | null;
}) => unknown;

let academy: AcademyIndex | undefined;
let studio: StudioIndex | undefined;
let calculate: Calculator | undefined;

export function useCalculator(fn: Calculator) {
  calculate = fn;
}
let embedQuery: ((input: string[], signal: AbortSignal) => Promise<number[][]>) | undefined;
let settings: ((collection: "academy" | "studio", options: { limit?: number }) => { limit: number; minimumSimilarity: number }) | undefined;

function passage(match: Match) {
  return {
    passageId: match.record.passageId,
    title: match.record.title,
    text: match.record.text,
    sourceUrl: match.record.sourceUrl,
    sourceName: match.record.sourceName ?? null,
    score: match.score,
    lexicalScore: match.lexicalScore ?? null,
    fused: match.fused ?? null,
  };
}

function requireKey() {
  if (!process.env.OPENAI_API_KEY?.trim()) {
    throw new Error("This search uses Vivian's embedding model and needs OPENAI_API_KEY in the MCP server environment.");
  }
}

export async function loadRetrieval() {
  const getty = await readAppJson<{
    attribution: string;
    license: string;
    licenseUrl: string;
    records: Passage[];
  }>("src/features/academy/getty-aat.json");
  const vectors = await readAppJson<unknown>("src/features/academy/academy-vectors.json");
  const { museumRecords } = await loadApp<{ museumRecords: Passage[] }>("src/features/academy/museum.ts");
  const embedding = await loadApp<{
    createSemanticSearch: (records: Passage[], index: unknown, label?: string) => SemanticSearch;
    embedAcademy: (input: string[], signal: AbortSignal) => Promise<number[][]>;
  }>("src/features/academy/embedding.server.ts");
  const encyclopaedia = [...getty.records, ...museumRecords].sort((a, b) => a.title.localeCompare(b.title, "en"));
  academy = {
    attribution: getty.attribution,
    license: getty.license,
    licenseUrl: getty.licenseUrl,
    search: embedding.createSemanticSearch(encyclopaedia, vectors),
  };

  const corpus = await readAppJson<{ passages: Passage[] }>("src/features/studio/studio-corpus.json");
  const studioVectors = await readAppJson<unknown>("src/features/studio/studio-vectors.json");
  const hybridModule = await loadApp<{
    createLexicalSearch: (records: Passage[]) => StudioIndex["lexical"];
    hybridRetrieve: StudioIndex["hybrid"];
  }>("src/features/studio/hybrid-search.ts");
  studio = {
    search: embedding.createSemanticSearch(corpus.passages, studioVectors, "studio"),
    lexical: hybridModule.createLexicalSearch(corpus.passages),
    hybrid: hybridModule.hybridRetrieve,
  };
  embedQuery = embedding.embedAcademy;

  const retrieval = await loadApp<{
    retrievalSettings: NonNullable<typeof settings>;
  }>("src/features/vivian/retrieval-settings.ts");
  settings = retrieval.retrievalSettings;

  const printSize = await loadApp<{ calculatePrintSize: Calculator }>("src/features/vivian/print-size.ts");
  calculate = printSize.calculatePrintSize;
}

export async function searchAcademy(query: string, limit: number) {
  requireKey();
  if (!academy || !embedQuery || !settings) throw new Error("Academy search is not loaded.");
  const { limit: topK, minimumSimilarity } = settings("academy", { limit });
  const signal = AbortSignal.timeout(15_000);
  const [vector] = await embedQuery([query], signal);
  return {
    engine: "Vivian academy retrieval",
    attribution: academy.attribution,
    license: academy.license,
    licenseUrl: academy.licenseUrl,
    results: academy.search(vector, topK, minimumSimilarity).map(passage),
  };
}

export async function searchStudio(query: string, limit: number) {
  requireKey();
  if (!studio || !embedQuery || !settings) throw new Error("Studio search is not loaded.");
  const { limit: topK, minimumSimilarity } = settings("studio", { limit });
  const signal = AbortSignal.timeout(15_000);
  const results = await studio.hybrid(query, signal, {
    embed: embedQuery,
    semantic: studio.search,
    lexical: studio.lexical,
    limit: topK,
    minimumSimilarity,
  });
  return { engine: "Vivian studio hybrid retrieval", results: results.map(passage) };
}

export function calculatePrintSize(input: {
  widthPx: number;
  heightPx: number;
  ppi?: number | null;
  printWidthMm?: number | null;
  printHeightMm?: number | null;
}) {
  if (!calculate) throw new Error("Vivian's print-size calculator is not loaded.");
  return { engine: "Vivian calculate_print_size", result: calculate(input) };
}
