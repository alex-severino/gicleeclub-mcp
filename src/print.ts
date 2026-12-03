// Deterministic print rules. No AI here: these are the checks that rules can answer reliably.
import sharp, { type Metadata } from "sharp";

export const PAPER_MM = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189] } as const;
export type Paper = keyof typeof PAPER_MM;
export const IDEAL_PPI = 300;
export const MIN_PPI = 200;

const MM_PER_INCH = 25.4;

// Effective PPI when the image is fitted inside the paper (no cropping), in its best orientation.
export function effectivePpi(widthPx: number, heightPx: number, paper: Paper): number {
  const [s, l] = PAPER_MM[paper];
  const imgLong = Math.max(widthPx, heightPx), imgShort = Math.min(widthPx, heightPx);
  const ppiLong = imgLong / (l / MM_PER_INCH), ppiShort = imgShort / (s / MM_PER_INCH);
  return Math.round(Math.min(ppiLong, ppiShort)); // limiting side when fitted
}

// How much of the paper area the image leaves empty (or would need cropping) when fitted.
export function aspectMismatchPct(widthPx: number, heightPx: number, paper: Paper): number {
  const [s, l] = PAPER_MM[paper];
  const img = Math.max(widthPx, heightPx) / Math.min(widthPx, heightPx);
  const pap = l / s;
  return Math.round((1 - Math.min(img, pap) / Math.max(img, pap)) * 100);
}

export function printSizes(widthPx: number, heightPx: number) {
  return (Object.keys(PAPER_MM) as Paper[]).map((paper) => {
    const ppi = effectivePpi(widthPx, heightPx, paper);
    const grade = ppi >= IDEAL_PPI ? "excellent" : ppi >= MIN_PPI ? "acceptable" : "too low";
    return { paper, mm: PAPER_MM[paper].join(" x "), effectivePpi: ppi, grade, aspectMismatchPct: aspectMismatchPct(widthPx, heightPx, paper) };
  });
}

type Status = "pass" | "warn" | "fail";
interface Check { check: string; status: Status; detail: string }

export async function preflight(input: Buffer, paper?: Paper) {
  const checks: Check[] = [];
  let meta: Metadata;
  try {
    meta = await sharp(input).metadata();
  } catch {
    return { status: "fail" as Status, checks: [{ check: "readable", status: "fail" as Status, detail: "File could not be read as an image." }] };
  }
  const { format, width = 0, height = 0, space, depth, hasAlpha, icc, density } = meta;

  checks.push(["jpeg", "tiff", "png"].includes(format ?? "")
    ? { check: "format", status: "pass", detail: `${format?.toUpperCase()} is accepted for printing.` }
    : { check: "format", status: "fail", detail: `${format ?? "unknown"} is not an accepted print format (use TIFF, JPEG or PNG).` });

  checks.push({ check: "dimensions", status: width && height ? "pass" : "fail", detail: `${width} x ${height} px.` });

  if (paper) {
    const ppi = effectivePpi(width, height, paper);
    checks.push({
      check: "resolution", status: ppi >= IDEAL_PPI ? "pass" : ppi >= MIN_PPI ? "warn" : "fail",
      detail: `About ${ppi} PPI at ${paper} (ideal ${IDEAL_PPI}, minimum ${MIN_PPI}).`,
    });
    const mis = aspectMismatchPct(width, height, paper);
    checks.push({ check: "aspect_ratio", status: mis <= 5 ? "pass" : "warn", detail: mis <= 5 ? `Close to ${paper} proportions.` : `${mis}% mismatch with ${paper}: expect borders or cropping.` });
  }

  checks.push(icc
    ? { check: "icc_profile", status: "pass", detail: "Embedded ICC profile found." }
    : { check: "icc_profile", status: "warn", detail: "No embedded ICC profile: colours will be assumed sRGB." });

  checks.push(space === "cmyk"
    ? { check: "colour_space", status: "warn", detail: "CMYK file: giclée printing expects RGB, colours may shift on conversion." }
    : { check: "colour_space", status: "pass", detail: `Colour space ${space}.` });

  checks.push({ check: "bit_depth", status: "pass", detail: depth === "ushort" ? "16-bit per channel." : "8-bit per channel." });
  if (hasAlpha) checks.push({ check: "transparency", status: "warn", detail: "Has transparency: transparent areas will print as paper white." });

  // Empty or near-blank file: almost no variation in any channel.
  const stats = await sharp(input).stats();
  const maxStdev = Math.max(...stats.channels.slice(0, 3).map((c) => c.stdev));
  checks.push(maxStdev < 2
    ? { check: "content", status: "fail", detail: "Image looks blank or a single flat colour." }
    : { check: "content", status: "pass", detail: "Image has visible content." });

  if (density) checks.push({ check: "metadata_dpi", status: "pass", detail: `File metadata says ${density} DPI (informational: print size decides real PPI).` });

  const status: Status = checks.some((c) => c.status === "fail") ? "fail" : checks.some((c) => c.status === "warn") ? "warn" : "pass";
  return { status, checks, needsHumanReview: status !== "pass" };
}
