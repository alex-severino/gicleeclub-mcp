// Studio preflight. Inspection reads metadata from the local file and does not decode pixels.
import { open, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { loadStudio } from "./engines.js";

type Mode = "exact" | "fit" | "fill";
type Orientation = "portrait" | "landscape";

type Dimensions = { width: number; height: number };

type Finding = { id: string; label: string; value: string; state: "pass" | "warn" | "fail" | "unknown" };

type FileMetadata = {
  format: string;
  width: number;
  height: number;
  colourMode: string | null;
  bitsPerSample: number[] | null;
  sampleFormats: number[] | null;
  extraSamples: number[] | null;
  compression: { label: string; kind: string } | null;
  embeddedPpi: { x: number | null; y: number | null; unit: string };
  icc: { status: string; family: string | null; acceptable: boolean; message: string | null } | null;
  layers: string;
  paths: string;
  masks: string;
  pages: number | null;
  imageData: string;
  diagnostics: { code: string; severity: string; message: string }[];
};

type Assessment = {
  mode: Mode;
  targetPpi: number;
  targetMm: Dimensions;
  effectivePpi: number | null;
  aspectRatioMatches: boolean;
  marginMm: { horizontal: number; vertical: number } | null;
  cropMm: { horizontal: number; vertical: number } | null;
  meetsResolution: boolean;
  compatible: boolean;
};

type Requirements = {
  version: string;
  targetPpi: number;
  format: string;
  colourMode: string;
  bitsPerSample: number;
  finalApproval: string;
};

type Size = { id: string; mm: readonly [number, number] };

type Studio = {
  inspectFile: (source: { size: number; slice: (start: number, end: number) => { arrayBuffer: () => Promise<ArrayBuffer> } }) => Promise<FileMetadata>;
  evaluateMetadata: (metadata: FileMetadata) => Finding[];
  assessPrint: (pixels: Dimensions, targetMm: Dimensions, options?: { mode?: Mode }) => Assessment;
  findCompatiblePrintSizes: (pixels: Dimensions, options?: { mode?: Mode; orientation?: Orientation | "auto" }) => Array<Assessment & { id: string; orientation: Orientation }>;
  requirements: Requirements;
  MetadataError: new (...args: never[]) => Error;
  sizes: Size[];
};

let studio: Studio | undefined;

export function sizesFromPricing(sizes: readonly { id: string; mm: readonly number[] }[]) {
  const parsed = sizes.map((size) => {
    const [short, long] = size.mm;
    if (short == null || long == null) throw new Error(`Studio size ${size.id} has no dimensions.`);
    return { id: size.id, mm: [short, long] as const };
  });
  if (parsed.length === 0) throw new Error("The studio size list is empty.");
  return parsed;
}

export function bindGeometry(engine: {
  assessPrint: Studio["assessPrint"];
  findCompatiblePrintSizes: Studio["findCompatiblePrintSizes"];
  requirements: Requirements;
  sizes: Size[];
  inspectFile?: Studio["inspectFile"];
  evaluateMetadata?: Studio["evaluateMetadata"];
  MetadataError?: Studio["MetadataError"];
}) {
  studio = {
    assessPrint: engine.assessPrint,
    findCompatiblePrintSizes: engine.findCompatiblePrintSizes,
    requirements: engine.requirements,
    sizes: engine.sizes,
    inspectFile: engine.inspectFile ?? (async () => { throw new Error("File inspection is only available on the local MCP server."); }),
    evaluateMetadata: engine.evaluateMetadata ?? (() => { throw new Error("File inspection is only available on the local MCP server."); }),
    MetadataError: engine.MetadataError ?? Error,
  };
}

export async function loadPrint() {
  const inspect = await loadStudio<{ inspectFile: Studio["inspectFile"] }>("src/lib/preflight/inspect.ts");
  const checks = await loadStudio<{ evaluateMetadata: Studio["evaluateMetadata"] }>("src/lib/preflight/checks.ts");
  const geometry = await loadStudio<{
    assessPrint: Studio["assessPrint"];
    findCompatiblePrintSizes: Studio["findCompatiblePrintSizes"];
  }>("src/lib/preflight/geometry.ts");
  const requirements = await loadStudio<{ PRINT_REQUIREMENTS: Requirements }>("src/lib/preflight/requirements.ts");
  const types = await loadStudio<{ MetadataError: Studio["MetadataError"] }>("src/lib/preflight/types.ts");
  const pricing = await loadStudio<{ pricing: { sizes: { id: string; mm: readonly number[] }[] } }>("src/lib/pricing.ts");
  bindGeometry({
    inspectFile: inspect.inspectFile,
    evaluateMetadata: checks.evaluateMetadata,
    assessPrint: geometry.assessPrint,
    findCompatiblePrintSizes: geometry.findCompatiblePrintSizes,
    requirements: requirements.PRINT_REQUIREMENTS,
    MetadataError: types.MetadataError,
    sizes: sizesFromPricing(pricing.pricing.sizes),
  });
}

function api() {
  if (!studio) throw new Error("The studio preflight engine is not loaded.");
  return studio;
}

export function paperIds(): [string, ...string[]] {
  const ids = api().sizes.map((size) => size.id);
  return ids as [string, ...string[]];
}

export function printRequirements() {
  return {
    engine: "gicleeclub preflight",
    requirements: api().requirements,
    pricesIncluded: false,
  };
}

function orientationsFor(orientation: Orientation | "auto"): Orientation[] {
  return orientation === "auto" ? ["portrait", "landscape"] : [orientation];
}

function sizeAssessments(pixels: Dimensions, mode: Mode, orientation: Orientation | "auto") {
  const engine = api();
  return engine.sizes.flatMap((size) => orientationsFor(orientation).map((facing) => {
    const [short, long] = size.mm;
    const target = facing === "portrait" ? { width: short, height: long } : { width: long, height: short };
    const assessment = engine.assessPrint(pixels, target, { mode });
    return { id: size.id, orientation: facing, ...assessment };
  }));
}

export function printSizes(widthPx: number, heightPx: number, mode: Mode, orientation: Orientation | "auto") {
  const pixels = { width: widthPx, height: heightPx };
  const engine = api();
  return {
    engine: "gicleeclub preflight geometry",
    pixels,
    mode,
    orientation,
    targetPpi: engine.requirements.targetPpi,
    sizes: sizeAssessments(pixels, mode, orientation),
    compatible: engine.findCompatiblePrintSizes(pixels, { mode, orientation }),
    requiresHumanReview: true,
    review: engine.requirements.finalApproval,
    pricesIncluded: false,
    note: "Geometry and pixel count only. The gallery catalogue does not store master-file pixel sizes.",
  };
}

function fileSource(path: string, size: number) {
  return {
    size,
    slice(start: number, end: number) {
      return {
        async arrayBuffer() {
          const handle = await open(path, "r");
          try {
            const length = end - start;
            const bytes = new Uint8Array(length);
            const { bytesRead } = await handle.read(bytes, 0, length, start);
            if (bytesRead !== length) throw new Error("The file ended before the requested bytes were read.");
            return bytes.buffer;
          } finally {
            await handle.close();
          }
        },
      };
    },
  };
}

function statusOf(findings: Finding[]) {
  const rows = findings.filter((finding) => finding.id !== "human-review");
  if (rows.some((finding) => finding.state === "fail")) return "fail";
  if (rows.some((finding) => finding.state === "warn" || finding.state === "unknown")) return "warn";
  return "pass";
}

function metadataSummary(metadata: FileMetadata) {
  return {
    format: metadata.format,
    width: metadata.width,
    height: metadata.height,
    colourMode: metadata.colourMode,
    bitsPerSample: metadata.bitsPerSample,
    sampleFormats: metadata.sampleFormats,
    extraSamples: metadata.extraSamples,
    compression: metadata.compression ? { label: metadata.compression.label, kind: metadata.compression.kind } : null,
    embeddedPpi: metadata.embeddedPpi,
    icc: metadata.icc ? { status: metadata.icc.status, family: metadata.icc.family, acceptable: metadata.icc.acceptable, message: metadata.icc.message } : null,
    layers: metadata.layers,
    paths: metadata.paths,
    masks: metadata.masks,
    pages: metadata.pages,
    imageData: metadata.imageData,
    diagnostics: metadata.diagnostics,
  };
}

export async function checkPrintFile(path: string, paper: string | undefined, mode: Mode) {
  const engine = api();
  const file = resolve(path);
  let info;
  try {
    info = await stat(file);
  } catch {
    throw new Error(`No file at ${path}.`);
  }
  if (!info.isFile()) throw new Error("That path is not a file.");

  let metadata: FileMetadata;
  try {
    metadata = await engine.inspectFile(fileSource(file, info.size));
  } catch (error) {
    if (error instanceof engine.MetadataError) throw error;
    throw new Error("The studio inspector could not read this file.");
  }

  const findings = engine.evaluateMetadata(metadata);
  const pixels = { width: metadata.width, height: metadata.height };
  const selected = paper ? engine.sizes.find((size) => size.id === paper) : undefined;
  if (paper && !selected) throw new Error(`Unknown paper size ${paper}.`);

  return {
    engine: "gicleeclub preflight",
    file: { path: file, bytes: info.size },
    pixelsDecoded: false,
    metadata: metadataSummary(metadata),
    findings,
    status: statusOf(findings),
    requiresHumanReview: true,
    review: engine.requirements.finalApproval,
    requirements: engine.requirements,
    print: selected ? { paper, mode, orientations: sizeAssessments(pixels, mode, "auto").filter((size) => size.id === paper) } : null,
  };
}
