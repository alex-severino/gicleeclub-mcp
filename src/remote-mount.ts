// Remote connector data, snapshotted from the two engine repos by scripts/sync-engines.mjs.
import gallery from "./vendor/app/src/features/club/gallery.json" with { type: "json" };
import { createGallerySearch } from "./vendor/app/src/features/club/gallery-search.js";
import { calculatePrintSize } from "./vendor/app/src/features/vivian/print-size.js";
import { assessPrint, findCompatiblePrintSizes } from "./vendor/studio/src/lib/preflight/geometry.js";
import { PRINT_REQUIREMENTS } from "./vendor/studio/src/lib/preflight/requirements.js";
import { pricing } from "./vendor/studio/src/lib/pricing.js";
import { bindGallery, type Artwork } from "./gallery.js";
import { bindGeometry, sizesFromPricing } from "./print.js";
import { useCalculator } from "./vivian.js";

bindGallery(gallery as Artwork[], createGallerySearch);
bindGeometry({
  assessPrint,
  findCompatiblePrintSizes,
  requirements: PRINT_REQUIREMENTS,
  sizes: sizesFromPricing(pricing.sizes),
});
useCalculator(calculatePrintSize);
