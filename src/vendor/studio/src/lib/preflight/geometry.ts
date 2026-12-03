import { pricing, type SizeId } from "../pricing.ts";

export const DEFAULT_PPI = 300;
export const MM_PER_INCH = 25.4;

export type Dimensions = { width: number; height: number };
export type PrintMode = "exact" | "fit" | "fill";
export type Orientation = "portrait" | "landscape";
export type PrintOptions = { mode?: PrintMode; targetPpi?: number };

/** Horizontal/vertical measurements apply to each edge, not both edges combined. */
type Edges = { horizontal: number; vertical: number };

export type PrintAssessment = {
  mode: PrintMode;
  targetPpi: number;
  targetMm: Dimensions;
  ppi: { x: number; y: number };
  /** Null when exact output would require changing the image's aspect ratio. */
  effectivePpi: number | null;
  aspectRatioMatches: boolean;
  imageMm: Dimensions | null;
  marginMm: Edges | null;
  cropMm: Edges | null;
  meetsResolution: boolean;
  /** Geometry and pixel count only; this is never studio print approval. */
  compatible: boolean;
};

export type StandardPrintAssessment = PrintAssessment & {
  id: SizeId;
  orientation: Orientation;
};

function positiveFinite(value: number, label: string) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be positive and finite`);
  }
}

function validatePixels(pixels: Dimensions) {
  for (const axis of ["width", "height"] as const) {
    if (!Number.isSafeInteger(pixels[axis]) || pixels[axis] < 1) {
      throw new RangeError(`Pixel ${axis} must be a positive safe integer`);
    }
  }
}

/** Natural image dimensions in mm. Embedded resolution metadata is not an input. */
export function calculatePrintSize(pixels: Dimensions, ppi = DEFAULT_PPI): Dimensions {
  validatePixels(pixels);
  positiveFinite(ppi, "PPI");
  const result = {
    width: pixels.width * MM_PER_INCH / ppi,
    height: pixels.height * MM_PER_INCH / ppi,
  };
  positiveFinite(result.width, "Calculated width");
  positiveFinite(result.height, "Calculated height");
  return result;
}

/**
 * Assess one orientation without stretching the artwork.
 * exact: the aspect ratio must match; fit: preserve all artwork with margins;
 * fill: fill the paper and report the crop on each edge.
 *
 * Exporting physical dimensions requires whole pixels. Resolution checks accept
 * the nearest whole pixel on each rendered image axis (at most half a pixel of
 * rounding), rather than a blanket tolerance in mm. All returned PPI stays raw.
 */
export function assessPrint(
  pixels: Dimensions,
  targetMm: Dimensions,
  { mode = "exact", targetPpi = DEFAULT_PPI }: PrintOptions = {},
): PrintAssessment {
  validatePixels(pixels);
  positiveFinite(targetMm.width, "Print width");
  positiveFinite(targetMm.height, "Print height");
  positiveFinite(targetPpi, "Target PPI");
  if (mode !== "exact" && mode !== "fit" && mode !== "fill") {
    throw new RangeError("Print mode must be exact, fit or fill");
  }

  const ppi = {
    x: pixels.width * MM_PER_INCH / targetMm.width,
    y: pixels.height * MM_PER_INCH / targetMm.height,
  };
  positiveFinite(ppi.x, "Calculated horizontal PPI");
  positiveFinite(ppi.y, "Calculated vertical PPI");

  // A common density must explain both axes within nearest-pixel rounding.
  const lowestPpi = Math.max(
    (pixels.width - 0.5) * MM_PER_INCH / targetMm.width,
    (pixels.height - 0.5) * MM_PER_INCH / targetMm.height,
  );
  const highestPpi = Math.min(
    (pixels.width + 0.5) * MM_PER_INCH / targetMm.width,
    (pixels.height + 0.5) * MM_PER_INCH / targetMm.height,
  );
  const aspectRatioMatches = lowestPpi <= highestPpi;
  const effectivePpi = mode === "exact" && !aspectRatioMatches
    ? null
    : mode === "fit" ? Math.max(ppi.x, ppi.y) : Math.min(ppi.x, ppi.y);
  const imageMm = effectivePpi === null
    ? null
    : mode === "exact" ? { ...targetMm } : calculatePrintSize(pixels, effectivePpi);

  const marginMm = imageMm === null ? null : {
    horizontal: mode === "fit" ? Math.max(0, targetMm.width - imageMm.width) / 2 : 0,
    vertical: mode === "fit" ? Math.max(0, targetMm.height - imageMm.height) / 2 : 0,
  };
  const cropMm = imageMm === null ? null : {
    horizontal: mode === "fill" ? Math.max(0, imageMm.width - targetMm.width) / 2 : 0,
    vertical: mode === "fill" ? Math.max(0, imageMm.height - targetMm.height) / 2 : 0,
  };

  const requiredMm = imageMm ?? targetMm;
  const meetsResolution = pixels.width >= Math.round(requiredMm.width / MM_PER_INCH * targetPpi)
    && pixels.height >= Math.round(requiredMm.height / MM_PER_INCH * targetPpi);

  return {
    mode,
    targetPpi,
    targetMm: { ...targetMm },
    ppi,
    effectivePpi,
    aspectRatioMatches,
    imageMm,
    marginMm,
    cropMm,
    meetsResolution,
    compatible: meetsResolution && effectivePpi !== null,
  };
}

/** Shared A sizes, with one best compatible orientation per size and no prices. */
export function findCompatiblePrintSizes(
  pixels: Dimensions,
  { orientation = "auto", ...options }: PrintOptions & { orientation?: Orientation | "auto" } = {},
): StandardPrintAssessment[] {
  validatePixels(pixels);
  if (orientation !== "auto" && orientation !== "portrait" && orientation !== "landscape") {
    throw new RangeError("Orientation must be auto, portrait or landscape");
  }
  const orientations: Orientation[] = orientation === "auto" ? ["portrait", "landscape"] : [orientation];

  return pricing.sizes.flatMap(({ id, mm: [short, long] }) => {
    const candidates = orientations.map((candidate) => ({
      ...assessPrint(pixels, candidate === "portrait"
        ? { width: short, height: long }
        : { width: long, height: short }, options),
      id,
      orientation: candidate,
    })).filter(({ compatible }) => compatible);
    // Fitting favours the largest image; filling favours the smallest crop.
    candidates.sort((a, b) => options.mode === "fit"
      ? (a.effectivePpi ?? 0) - (b.effectivePpi ?? 0)
      : (b.effectivePpi ?? 0) - (a.effectivePpi ?? 0));
    return candidates.length ? [candidates[0]] : [];
  });
}
