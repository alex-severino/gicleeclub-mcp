// Vivian's gallery search. The catalogue is CC0 works from the Met and the Art Institute of Chicago.
// It does not store master-file pixel sizes, so print tools never invent them.
import { loadApp, readAppJson } from "./engines.js";

export type Artwork = {
  id: string;
  title: string;
  artist: string;
  date: string;
  style: string;
  category: string;
  image: string;
  colour: string;
  description: string;
  insights: string[];
  source: string;
  sourceUrl: string;
  licence: string;
  creditLine: string;
};

type GalleryMatch = { record: { id: string }; score: number; lexicalScore?: number };

let works: Artwork[] = [];
let search: (query: string, limit?: number) => GalleryMatch[] = () => [];

function openAccess(work: Artwork) {
  return work.licence === "CC0" && (work.source === "artic" || work.source === "met");
}

export function presentArtwork(work: Artwork) {
  return {
    id: work.id,
    title: work.title,
    artist: work.artist,
    date: work.date,
    style: work.style,
    category: work.category,
    colour: work.colour,
    description: work.description,
    insights: work.insights,
    image: work.image,
    source: work.source,
    sourceUrl: work.sourceUrl,
    licence: work.licence,
    creditLine: work.creditLine,
    openAccess: true,
    masterPixels: null,
  };
}

export function bindGallery(raw: Artwork[], createSearch: (items: readonly Artwork[]) => (query: string, limit?: number) => GalleryMatch[]) {
  if (!Array.isArray(raw)) throw new Error("The gallery catalogue is not a list.");
  works = raw.filter((work) => work && typeof work.id === "string" && typeof work.title === "string" && openAccess(work));
  search = createSearch(works);
}

export async function loadGallery() {
  const raw = await readAppJson<Artwork[]>("src/features/club/gallery.json");
  const { createGallerySearch } = await loadApp<{
    createGallerySearch: (items: readonly Artwork[]) => (query: string, limit?: number) => GalleryMatch[];
  }>("src/features/club/gallery-search.ts");
  bindGallery(raw, createGallerySearch);
}

export function searchArtworks(query: string, limit: number) {
  const byId = new Map(works.map((work) => [work.id, work]));
  return search(query, limit).flatMap((match) => {
    const work = byId.get(match.record.id);
    return work ? [{ ...presentArtwork(work), score: match.score, lexicalScore: match.lexicalScore ?? null }] : [];
  });
}

export function getArtwork(id: string) {
  const work = works.find((item) => item.id === id);
  return work ? presentArtwork(work) : undefined;
}

export const gallerySource = "Giclée Club gallery catalogue, the same lexical search Vivian uses. CC0 works only. Master-file pixel sizes are not in the catalogue.";
