import { getCollection, type CollectionEntry } from "astro:content";
import edgesJson from "../content/edges.json";
import challengesJson from "../content/challenges.json";
import { challengeSchema, edgeSchema, type NodeData } from "./schema.ts";
import { edgesOf, otherEnd, publishedGraph, validateGraph } from "./graph.ts";
import { pathOf } from "./lenses.ts";
import type { PublicGraph, PublicNode } from "./public.ts";

const entries = await getCollection("nodes");
const everything = {
  nodes: entries.map((e) => e.data),
  edges: edgeSchema.array().parse(edgesJson),
  challenges: challengeSchema.array().parse(challengesJson),
};
const problems = validateGraph(everything);
if (problems.length > 0) throw new Error(`Content validation failed:\n${problems.join("\n")}`);

const open = publishedGraph(everything);
const order = (a: NodeData, b: NodeData) => a.order - b.order || a.title.localeCompare(b.title);

/** Published content only. Nothing else in the site should read the collection directly. */
export const nodes = [...open.nodes].sort(order);
export const edges = open.edges;
export const challenges = open.challenges;

const byId = new Map(nodes.map((n) => [n.id, n]));
export function getNode(id: string): NodeData {
  const node = byId.get(id);
  if (!node) throw new Error(`"${id}" is not published`);
  return node;
}
export function entryFor(id: string): CollectionEntry<"nodes"> {
  const entry = entries.find((e) => e.data.id === id && e.data.status === "published");
  if (!entry) throw new Error(`"${id}" is not published`);
  return entry;
}
export const connectionsOf = (id: string) =>
  edgesOf(edges, id).map((edge) => ({ edge, node: getNode(otherEnd(edge, id)) }));

export const toPublic = (n: NodeData): PublicNode => ({
  id: n.id,
  kind: n.kind,
  title: n.title,
  label: n.label ?? n.title,
  summary: n.summary,
  domains: n.domains,
  lenses: n.lenses,
  href: pathOf(n),
  map: n.map,
  size: edgesOf(edges, n.id).length,
});

/** The whitelist of fields that reach the browser. Provenance stays behind. */
export const publicGraph: PublicGraph = {
  nodes: nodes.map(toPublic),
  edges: edges.map(({ id, from, to, label, explanation, relation, playable, reading }) => ({ id, from, to, label, explanation, relation, playable, reading })),
  challenges,
};

export function span(node: Pick<NodeData, "start" | "end">): string {
  const start = node.start?.slice(0, 4);
  if (!start) return "";
  return `${start} – ${node.end?.slice(0, 4) ?? "present"}`;
}
