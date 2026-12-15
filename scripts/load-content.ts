/** Reads the content files without Astro, for validation and tests. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "astro/zod";
import { challengeSchema, edgeSchema, nodeSchema } from "../src/lib/schema.ts";
import type { Graph } from "../src/lib/graph.ts";

const root = new URL("../src/content/", import.meta.url).pathname;

function check<T>(schema: z.ZodType<T>, value: unknown, where: string): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new Error(`${where}\n${z.prettifyError(result.error)}`);
}

export function loadContent(): Graph {
  const dir = join(root, "nodes");
  const nodes = readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((file) => {
      const match = /^---\n([\s\S]*?)\n---/.exec(readFileSync(join(dir, file), "utf8"));
      if (!match) throw new Error(`${file}: missing frontmatter`);
      const node = check(nodeSchema, parse(match[1] ?? ""), file);
      if (file !== `${node.id}.md`) throw new Error(`${file}: file name should match its ID, "${node.id}"`);
      return node;
    });
  const json = (name: string) => JSON.parse(readFileSync(join(root, name), "utf8")) as unknown;
  return {
    nodes,
    edges: check(z.array(edgeSchema), json("edges.json"), "edges.json"),
    challenges: check(z.array(challengeSchema), json("challenges.json"), "challenges.json"),
  };
}
