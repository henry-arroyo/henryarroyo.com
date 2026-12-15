export interface SearchItem { title: string; label: string; summary: string; kind: string; subjects: string[]; href: string }

const fold = (text: string) =>
  text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[ʻ‘’']/g, "");

/** Every word must match somewhere. Titles count most, then subjects, then summaries. */
export function search(items: readonly SearchItem[], query: string): SearchItem[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return items
    .map((item, index) => {
      const title = fold(`${item.title} ${item.label}`);
      const subjects = fold(`${item.kind} ${item.subjects.join(" ")}`);
      const summary = fold(item.summary);
      let score = 0;
      for (const word of words) {
        const starts = title.split(/\s+/).some((t) => t.startsWith(word));
        const points = (starts ? 10 : title.includes(word) ? 6 : 0) + (subjects.includes(word) ? 3 : 0) + (summary.includes(word) ? 2 : 0);
        if (points === 0) return { item, index, score: 0 };
        score += points;
      }
      return { item, index, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((r) => r.item);
}
