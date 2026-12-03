type AcademyRecord = {
  id: string;
  title: string;
  aliases: string[];
  text: string;
  passageId: string;
  sourceUrl: string;
  sourceName?: string;
  documentId?: string;
  category?: string;
};
type AcademyMatch = { record: AcademyRecord; score: number; lexicalScore?: number };

// Lexical search over the static gallery. The app does not call a museum API at answer time.

export type GalleryWork = {
  id: string;
  title: string;
  artist: string;
  date: string;
  style: string;
  description: string;
  sourceUrl: string;
  creditLine: string;
  category?: string;
};

const stopWords = new Set(
  'a an and any are ask can could do does for from gallery how i in include includes is it me my of on or our please recommend recommendation show the there this to what which who with would you your'.split(' '),
);

const weights = { title: 5, artist: 5, style: 3, date: 2, description: 1 } as const;

function tokens(text: string) {
  const normalized = text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/colour/g, 'color');
  return (normalized.match(/[a-z0-9]+/g) ?? []).filter((word) => word.length > 1 && !stopWords.has(word));
}

export function galleryRecord(work: GalleryWork): AcademyRecord {
  return {
    id: work.id,
    title: work.title,
    aliases: [work.artist, work.date, work.style],
    text: `${work.artist}, ${work.title}, ${work.date}, ${work.style}. ${work.description} ${work.creditLine}`,
    passageId: `gallery-${work.id}`,
    sourceUrl: work.sourceUrl,
    sourceName: work.creditLine,
    documentId: work.id,
    category: work.category,
  };
}

export function createGallerySearch(works: readonly GalleryWork[]) {
  const index = works.map((work) => ({
    record: galleryRecord(work),
    title: tokens(work.title),
    artist: tokens(work.artist),
    date: tokens(work.date),
    style: tokens(work.style),
    description: tokens(work.description),
    titlePhrase: tokens(work.title).join(' '),
    artistPhrase: tokens(work.artist).join(' '),
  }));

  return function searchGallery(query: string, limit = 4): AcademyMatch[] {
    const words = tokens(query);
    const terms = [...new Set(words)];
    if (terms.length === 0) return [];
    const phrase = words.join(' ');
    return index
      .map((entry) => {
        let raw = 0;
        for (const term of terms) {
          if (entry.title.includes(term)) raw += weights.title;
          if (entry.artist.includes(term)) raw += weights.artist;
          if (entry.style.includes(term)) raw += weights.style;
          if (entry.date.includes(term)) raw += weights.date;
          if (entry.description.includes(term)) raw += weights.description;
        }
        if (entry.titlePhrase && phrase.includes(entry.titlePhrase)) raw += 8;
        if (entry.artistPhrase && phrase.includes(entry.artistPhrase)) raw += 8;
        return { entry, raw };
      })
      .filter(({ raw }) => raw >= 2)
      .sort((a, b) => b.raw - a.raw
        || a.entry.record.title.localeCompare(b.entry.record.title, 'en')
        || a.entry.record.id.localeCompare(b.entry.record.id, 'en'))
      .slice(0, limit)
      .map(({ entry, raw }) => ({ record: entry.record, score: Math.min(0.99, raw / 16), lexicalScore: raw }));
  };
}
