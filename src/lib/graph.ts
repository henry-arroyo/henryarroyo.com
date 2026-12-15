import { DOMAINS } from "./vocabulary.ts";
import type { Challenge, Edge, NodeData } from "./schema.ts";

type EdgeLike = Pick<Edge, "id" | "from" | "to">;
type Playable = EdgeLike & Pick<Edge, "playable">;

export interface Graph {
  nodes: NodeData[];
  edges: Edge[];
  challenges: Challenge[];
}

/** The far end of an edge, seen from `id`. Edges are traversable both ways. */
export const otherEnd = (edge: EdgeLike, id: string) => (edge.from === id ? edge.to : edge.from);

export const edgesOf = <T extends EdgeLike>(edges: readonly T[], id: string): T[] =>
  edges.filter((e) => e.from === id || e.to === id);

/** Breadth-first search. Returns a shortest list of node IDs, or null. */
export function shortestPath(edges: readonly Playable[], from: string, to: string): string[] | null {
  const cameFrom = new Map<string, string | null>([[from, null]]);
  const queue = [from];
  for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
    if (at === to) {
      const path: string[] = [];
      for (let step: string | null = at; step !== null; step = cameFrom.get(step) ?? null) path.unshift(step);
      return path;
    }
    for (const edge of edges) {
      if (!edge.playable || (edge.from !== at && edge.to !== at)) continue;
      const next = otherEnd(edge, at);
      if (cameFrom.has(next)) continue;
      cameFrom.set(next, at);
      queue.push(next);
    }
  }
  return null;
}

/** Pages refer to these by name. */
export const STARTS = ["little-cities", "both-sides-of-the-curtain", "space-inside-a-room"];
const ANCHORS = [...DOMAINS, ...STARTS];

/** Problems that should stop a build. Drafts are checked too, so publishing one holds no surprises. */
export function validateGraph({ nodes, edges, challenges }: Graph): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const { id } of nodes) {
    if (ids.has(id)) problems.push(`Duplicate node ID "${id}"`);
    ids.add(id);
  }
  const edgeIds = new Set<string>();
  const pairs = new Set<string>();
  for (const edge of edges) {
    if (edgeIds.has(edge.id)) problems.push(`Duplicate edge ID "${edge.id}"`);
    edgeIds.add(edge.id);
    for (const end of [edge.from, edge.to]) {
      if (!ids.has(end)) problems.push(`Edge "${edge.id}" points to missing node "${end}"`);
    }
    if (edge.from === edge.to) problems.push(`Edge "${edge.id}" connects a node to itself`);
    if (edge.reading && !ids.has(edge.reading)) problems.push(`Edge "${edge.id}" recommends missing node "${edge.reading}"`);
    const pair = [edge.from, edge.to].sort().join("|");
    if (pairs.has(pair)) problems.push(`Edge "${edge.id}" repeats the pair ${pair.replace("|", " and ")}`);
    pairs.add(pair);
  }
  for (const challenge of challenges) {
    for (const end of [challenge.from, challenge.to]) {
      if (!ids.has(end)) problems.push(`Challenge "${challenge.id}" points to missing node "${end}"`);
    }
  }
  const published = publishedGraph({ nodes, edges, challenges });
  for (const id of ANCHORS) {
    if (!published.nodes.some((n) => n.id === id)) problems.push(`"${id}" has to stay published, because the front page is built around it`);
  }
  if (!published.edges.some((e) => e.id === "listening")) problems.push('The "Listening" connection has to stay, because the front page opens with it');
  for (const node of published.nodes) {
    if (edgesOf(published.edges, node.id).length === 0) problems.push(`Published node "${node.id}" has no published connection`);
    if (node.kind === "recording" && !node.soundcloud) problems.push(`Recording "${node.id}" needs a SoundCloud address`);
    if (node.kind === "question" && !(node.view && node.objection)) {
      problems.push(`Question "${node.id}" needs both a view and an objection`);
    }
  }
  return problems;
}

/** A challenge is fair if it can be solved within its limit and is not a single hop. */
export function isFair(challenge: Challenge, edges: readonly Playable[]): boolean {
  const path = shortestPath(edges, challenge.from, challenge.to);
  if (!path) return false;
  const distance = path.length - 1;
  return distance >= 2 && distance <= challenge.moves;
}

/** Everything that may leave the build: published nodes, edges between them, fair challenges. */
export function publishedGraph({ nodes, edges, challenges }: Graph): Graph {
  const open = nodes.filter((n) => n.status === "published");
  const ids = new Set(open.map((n) => n.id));
  const safeEdges = edges
    .filter((e) => ids.has(e.from) && ids.has(e.to))
    .map((e) => (e.reading && !ids.has(e.reading) ? { ...e, reading: undefined } : e));
  return {
    nodes: open,
    edges: safeEdges,
    challenges: challenges.filter((c) => ids.has(c.from) && ids.has(c.to) && isFair(c, safeEdges)),
  };
}
