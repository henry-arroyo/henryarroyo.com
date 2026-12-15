import { isFair, publishedGraph, validateGraph } from "../src/lib/graph.ts";
import { loadContent } from "./load-content.ts";

try {
  const graph = loadContent();
  const problems = validateGraph(graph);
  if (problems.length > 0) throw new Error(problems.map((p) => `  • ${p}`).join("\n"));
  const open = publishedGraph(graph);
  for (const c of graph.challenges) {
    if (!isFair(c, open.edges)) console.warn(`Skipping challenge "${c.id}": not solvable in 2–${c.moves} moves.`);
  }
  console.log(
    `Content is valid. Publishing ${open.nodes.length} of ${graph.nodes.length} nodes, ` +
      `${open.edges.length} of ${graph.edges.length} connections, ${open.challenges.length} of ${graph.challenges.length} challenges.`,
  );
} catch (error) {
  console.error(`Content validation failed\n${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
