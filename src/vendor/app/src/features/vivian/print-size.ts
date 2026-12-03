// Deterministic print geometry so that Vivian never does pixel arithmetic in the model.

export type PrintSizeInput = {
  widthPx: number;
  heightPx: number;
  ppi?: number | null;
  printWidthMm?: number | null;
  printHeightMm?: number | null;
};

export type PrintSizeResult = {
  input: { widthPx: number; heightPx: number; ppi: number; printWidthMm: number | null; printHeightMm: number | null };
  maximum: { widthMm: number; heightMm: number; widthCm: number; heightCm: number; widthIn: number; heightIn: number };
  plan?: {
    effectivePpiWidth: number;
    effectivePpiHeight: number;
    requiredWidthPx: number;
    requiredHeightPx: number;
    meetsTarget: boolean;
    proportionDifferencePercent: number;
  };
  sentences: string[];
};

const mmPerInch = 25.4;
const round = (value: number, places: number) => Number(value.toFixed(places));
const integer = (value: number) => value.toLocaleString('en-GB');

function inRange(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum;
}

export function calculatePrintSize({ widthPx, heightPx, ppi, printWidthMm, printHeightMm }: PrintSizeInput): PrintSizeResult {
  const target = ppi ?? 300;
  if (!Number.isInteger(widthPx) || !Number.isInteger(heightPx) || !inRange(widthPx, 1, 500_000) ||
      !inRange(heightPx, 1, 500_000) || !inRange(target, 1, 4800)) {
    throw new RangeError('Pixel dimensions must be whole numbers and the PPI target must be between 1 and 4800.');
  }
  const hasPlan = printWidthMm != null || printHeightMm != null;
  if (hasPlan && (!inRange(printWidthMm, 1, 100_000) || !inRange(printHeightMm, 1, 100_000))) {
    throw new RangeError('Give both print dimensions in millimetres.');
  }

  const widthMm = (widthPx / target) * mmPerInch;
  const heightMm = (heightPx / target) * mmPerInch;
  const maximum = {
    widthMm: round(widthMm, 1), heightMm: round(heightMm, 1),
    widthCm: round(widthMm / 10, 1), heightCm: round(heightMm / 10, 1),
    widthIn: round(widthPx / target, 2), heightIn: round(heightPx / target, 2),
  };
  const sentences = [
    `${integer(widthPx)} × ${integer(heightPx)} pixels at ${target} PPI give a maximum print size of ` +
    `${maximum.widthMm} × ${maximum.heightMm} mm (${maximum.widthCm} × ${maximum.heightCm} cm, ` +
    `${maximum.widthIn} × ${maximum.heightIn} in).`,
  ];
  const result: PrintSizeResult = {
    input: { widthPx, heightPx, ppi: target, printWidthMm: printWidthMm ?? null, printHeightMm: printHeightMm ?? null },
    maximum,
    sentences,
  };

  if (hasPlan) {
    // Paper can be turned, so the print takes the image's orientation, as in the studio's AI Preflight.
    const rotated = (widthPx > heightPx && (printWidthMm as number) < (printHeightMm as number)) ||
      (widthPx < heightPx && (printWidthMm as number) > (printHeightMm as number));
    const planWidth = (rotated ? printHeightMm : printWidthMm) as number;
    const planHeight = (rotated ? printWidthMm : printHeightMm) as number;
    result.input.printWidthMm = planWidth;
    result.input.printHeightMm = planHeight;
    if (rotated) {
      sentences.push(`The print size was turned to ${planWidth} × ${planHeight} mm to match the image’s ${widthPx > heightPx ? 'landscape' : 'portrait'} orientation.`);
    }
    const effectivePpiWidth = round(widthPx / (planWidth / mmPerInch), 1);
    const effectivePpiHeight = round(heightPx / (planHeight / mmPerInch), 1);
    // Exports round each dimension to the nearest whole pixel.
    const requiredWidthPx = Math.round((planWidth / mmPerInch) * target);
    const requiredHeightPx = Math.round((planHeight / mmPerInch) * target);
    const meetsTarget = widthPx >= requiredWidthPx && heightPx >= requiredHeightPx;
    const proportionDifferencePercent = round(Math.abs((widthPx / heightPx) / (planWidth / planHeight) - 1) * 100, 1);
    result.plan = { effectivePpiWidth, effectivePpiHeight, requiredWidthPx, requiredHeightPx, meetsTarget, proportionDifferencePercent };
    sentences.push(
      `At ${planWidth} × ${planHeight} mm the effective resolution is ${effectivePpiWidth} PPI across the width and ` +
      `${effectivePpiHeight} PPI across the height.`,
      `${target} PPI at that size needs at least ${integer(requiredWidthPx)} × ${integer(requiredHeightPx)} pixels, so the file ` +
      `${meetsTarget ? 'meets' : 'does not meet'} the pixel requirement, allowing nearest-pixel rounding.`,
      proportionDifferencePercent < 0.5
        ? 'The image and print proportions match.'
        : `The image and print proportions differ by ${proportionDifferencePercent}%.`,
    );
  }
  return result;
}
