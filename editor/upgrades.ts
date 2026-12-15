/**
 * What to do with existing content when the structure of the site changes.
 *
 * Text on the live site belongs to the person who wrote it, so a release never drops any. New fields are filled from
 * the repository. If text would be left without a place, the release stops and names it. Then add an entry here that
 * moves it, or retires it to retired.json. Entries run once, in order, over current content and every earlier version.
 * Earlier versions of a page are upgraded one page at a time, so a `copy` function can't count on other pages being there.
 * Add to the end. Never edit or remove one that has been released.
 *
 *   { note: "Summaries became intros", item: ({ summary, ...data }) => ({ ...data, intro: summary }) }
 *   { note: "The rhythm section is gone", retire: ["musician.rhythmHeading", "musician.rhythmText"] }
 */
type Fields = Record<string, unknown>;
export interface Upgrade {
  note: string;
  item?: (data: Fields) => Fields;
  edge?: (edge: Fields) => Fields;
  copy?: (copy: Record<string, Fields>) => Record<string, Fields>;
  /** "section.field", or "section" for a whole page. */
  retire?: string[];
}

export const UPGRADES: Upgrade[] = [];
