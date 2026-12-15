/** Words that belong to a page and not to a node. Edited in src/content/copy.json, or with `npm run edit`. */
import copy from "../content/copy.json";

export { copy };

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** Blank lines separate paragraphs, and [text](/path/) makes a link. Everything else is plain text. */
export const paragraphs = (text: string): string[] =>
  text
    .split(/\n\s*\n/)
    .filter((p) => p.trim())
    .map((p) => escape(p.trim()).replace(/\[([^\]]+)\]\(((?:\/|https:\/\/)[^)\s]*)\)/g, '<a href="$2">$1</a>'));
