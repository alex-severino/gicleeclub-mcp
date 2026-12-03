/** Versioned studio policy, shared by the local checker and investigation tools. */
export const PRINT_REQUIREMENTS = Object.freeze({
  version: "2026-11-16",
  targetPpi: 300,
  format: "TIFF",
  colourMode: "RGB",
  bitsPerSample: 8,
  sampleFormat: "unsigned-integer",
  profileFamilies: ["sRGB", "Adobe RGB (1998)"],
  compression: "None",
  preparation: ["Flatten the image", "Remove paths, masks and extra/alpha channels", "Include optional borders inside the final print dimensions", "Keep essential content 10 mm from the edges", "Do not upscale to invent missing detail"],
  finalApproval: "Studio review is required. Metadata cannot establish sharpness, colour accuracy, original detail, safe-area content or absence of upscaling.",
});
