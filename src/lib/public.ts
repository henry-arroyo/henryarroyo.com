import type { Challenge, Edge, NodeData } from "./schema.ts";

export interface PublicNode extends Pick<NodeData, "id" | "kind" | "title" | "summary" | "domains" | "lenses" | "map"> {
  label: string;
  href: string;
  /** Number of published connections. Drives star size. */
  size: number;
}
export interface PublicGraph {
  nodes: PublicNode[];
  edges: Edge[];
  challenges: Challenge[];
}
