import assert from "node:assert/strict";
import { test } from "node:test";
import { isFair, publishedGraph, shortestPath, validateGraph, type Graph } from "../../src/lib/graph.ts";
import { edgeSchema, nodeSchema } from "../../src/lib/schema.ts";
import { loadContent } from "../../scripts/load-content.ts";

const real = loadContent();
const open = publishedGraph(real);
const copy = (): Graph => structuredClone(real);

test("the real content is valid", () => assert.deepEqual(validateGraph(real), []));

test("drafts, and edges that touch them, are held back", () => {
  assert.ok(real.nodes.some((n) => n.status === "draft"), "keep one draft as a canary");
  assert.ok(open.nodes.every((n) => n.status === "published"));
  assert.ok(!JSON.stringify(open).includes("DRAFT-CANARY"));
  const graph = copy();
  graph.nodes.find((n) => n.id === "music")!.status = "private";
  const shrunk = publishedGraph(graph);
  assert.ok(shrunk.edges.every((e) => e.from !== "music" && e.to !== "music"));
});

test("duplicate IDs, missing endpoints and bad challenges are reported", () => {
  const graph = copy();
  graph.nodes.push(graph.nodes[0]!);
  graph.edges.push({ ...graph.edges[0]!, id: "ghost", to: "nowhere" });
  graph.challenges.push({ id: "lost", from: "music", to: "nowhere", moves: 3 });
  const problems = validateGraph(graph).join("\n");
  assert.match(problems, /Duplicate node ID/);
  assert.match(problems, /"ghost" points to missing node "nowhere"/);
  assert.match(problems, /Challenge "lost"/);
});

test("invalid lens names and thin explanations fail the schema", () => {
  assert.equal(nodeSchema.safeParse({ ...real.nodes[0], lenses: ["wizard"] }).success, false);
  assert.equal(edgeSchema.safeParse({ ...real.edges[0], explanation: "Related." }).success, false);
});

test("every candidate route in the brief exists", () => {
  const routes = [
    ["trombone", "ensemble", "coordination", "distributed-systems", "technology"],
    ["trombone", "music", "leadership", "technology", "security"],
    ["music", "harmonics", "mathematics", "curiosity"],
    ["the-lab", "distributed-systems", "resilience", "security"],
    ["curiosity", "perception", "music"],
  ];
  for (const route of routes) {
    for (let i = 1; i < route.length; i += 1) {
      const [a, b] = [route[i - 1], route[i]];
      assert.ok(open.edges.some((e) => e.playable && ((e.from === a && e.to === b) || (e.from === b && e.to === a))), `${a} to ${b}`);
    }
  }
});

test("Trombone to Security takes exactly four moves at best, and paths work both ways", () => {
  assert.equal(shortestPath(open.edges, "trombone", "security")!.length - 1, 4);
  assert.equal(shortestPath(open.edges, "security", "trombone")!.length - 1, 4);
});

test("every published challenge is fair; impossible and trivial ones are skipped", () => {
  assert.equal(open.challenges.length, real.challenges.length);
  assert.equal(isFair({ id: "t", from: "music", to: "leadership", moves: 4 }, open.edges), false);
  const cut = open.edges.filter((e) => e.from !== "security" && e.to !== "security");
  assert.equal(isFair(open.challenges[0]!, cut), false);
});

test("the published graph is one connected piece", () => {
  for (const node of open.nodes) assert.ok(shortestPath(open.edges, "music", node.id), node.id);
});
