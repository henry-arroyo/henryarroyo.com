import type { APIRoute } from "astro";
import { nodes } from "../lib/content.ts";
import { domainInfo, kindInfo, pathOf } from "../lib/lenses.ts";
import type { SearchItem } from "../lib/search.ts";

export const GET: APIRoute = () => {
  const items: SearchItem[] = nodes.map((n) => ({
    title: n.title,
    label: n.label ?? "",
    summary: n.summary,
    kind: kindInfo[n.kind].one,
    subjects: n.domains.map((d) => domainInfo[d]),
    href: pathOf(n),
  }));
  return new Response(JSON.stringify(items), { headers: { "Content-Type": "application/json" } });
};
