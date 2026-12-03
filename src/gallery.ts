// Gallery adapter. Uses the live Giclée Club gallery API when GALLERY_API_URL is set,
// otherwise a small fixture of open-access museum works so the server runs out of the box.
// Rule: only open-access works are exposed until artists' permission is confirmed.

export interface Artwork {
  id: string;
  title: string;
  artist: string;
  year: string;
  source: string; // where the work comes from (museum, collection)
  openAccess: boolean;
  tags: string[];
  widthPx: number;
  heightPx: number;
  sample?: boolean; // true when the pixel size is a placeholder, not the real master file
}

// Pixel sizes below are placeholders for the demo, not the museums' real master files.
const FIXTURE: Artwork[] = [
  { id: "met-great-wave", title: "Under the Wave off Kanagawa (The Great Wave)", artist: "Katsushika Hokusai", year: "c. 1830-32", source: "The Metropolitan Museum of Art (Open Access)", openAccess: true, tags: ["japanese", "woodblock", "sea", "blue", "wave"], widthPx: 6000, heightPx: 4040, sample: true },
  { id: "met-wheat-field-cypresses", title: "Wheat Field with Cypresses", artist: "Vincent van Gogh", year: "1889", source: "The Metropolitan Museum of Art (Open Access)", openAccess: true, tags: ["landscape", "post-impressionism", "yellow", "green", "sky"], widthPx: 5200, heightPx: 4100, sample: true },
  { id: "aic-grande-jatte", title: "A Sunday on La Grande Jatte - 1884", artist: "Georges Seurat", year: "1884-86", source: "Art Institute of Chicago (Open Access)", openAccess: true, tags: ["pointillism", "park", "people", "green", "summer"], widthPx: 4500, heightPx: 3000, sample: true },
  { id: "aic-water-lilies", title: "Water Lilies", artist: "Claude Monet", year: "1906", source: "Art Institute of Chicago (Open Access)", openAccess: true, tags: ["impressionism", "water", "flowers", "blue", "green", "calm"], widthPx: 3600, heightPx: 3500, sample: true },
];

const API = process.env.GALLERY_API_URL?.replace(/\/$/, "");

// Map whatever the live API returns onto Artwork. Adjust field names to the real API.
function fromApi(raw: any): Artwork {
  return {
    id: String(raw.id),
    title: raw.title ?? "Untitled",
    artist: raw.artist ?? raw.artistName ?? "Unknown",
    year: String(raw.year ?? raw.date ?? ""),
    source: raw.source ?? "Giclée Club",
    openAccess: Boolean(raw.openAccess ?? raw.public ?? false),
    tags: raw.tags ?? [],
    widthPx: Number(raw.widthPx ?? raw.width ?? 0),
    heightPx: Number(raw.heightPx ?? raw.height ?? 0),
  };
}

async function fetchJson(path: string): Promise<any> {
  const res = await fetch(`${API}${path}`, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Gallery API ${res.status} for ${path}`);
  return res.json();
}

export async function searchArtworks(query: string, limit = 5): Promise<Artwork[]> {
  let works: Artwork[];
  if (API) {
    const data = await fetchJson(`/artworks?q=${encodeURIComponent(query)}&limit=${limit}`);
    works = (Array.isArray(data) ? data : data.items ?? []).map(fromApi);
  } else {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    works = FIXTURE.map((w) => {
      const hay = [w.title, w.artist, w.year, ...w.tags].join(" ").toLowerCase();
      return { w, score: terms.filter((t) => hay.includes(t)).length };
    })
      .filter((x) => x.score > 0 || terms.length === 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.w);
  }
  return works.filter((w) => w.openAccess).slice(0, limit);
}

export async function getArtwork(id: string): Promise<Artwork | undefined> {
  const w = API ? fromApi(await fetchJson(`/artworks/${encodeURIComponent(id)}`)) : FIXTURE.find((x) => x.id === id);
  return w && w.openAccess ? w : undefined;
}

export const usingLiveApi = Boolean(API);
