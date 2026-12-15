import assert from "node:assert/strict";
import { test } from "node:test";
import { choices, here, isStuck, isWon, move, movesLeft, restoreRun, startRun, undo, type Run } from "../../src/lib/game.ts";
import { publishedGraph } from "../../src/lib/graph.ts";
import { search } from "../../src/lib/search.ts";
import { loadContent } from "../../scripts/load-content.ts";

const { edges, challenges } = publishedGraph(loadContent());
const challenge = challenges.find((c) => c.id === "trombone-to-security")!;
const walk = (...steps: string[]): Run => steps.reduce((run, step) => move(run, step, edges), startRun(challenge));

test("several different routes win", () => {
  for (const route of [["music", "leadership", "technology", "security"], ["ensemble", "coordination", "resilience", "security"], ["ensemble", "leadership", "technology", "security"]]) {
    const run = walk(...route);
    assert.ok(isWon(run), route.join(" "));
    assert.deepEqual(choices(run, edges), []);
  }
});

test("illegal moves change nothing", () => {
  const run = startRun(challenge);
  assert.equal(move(run, "security", edges), run);
  assert.equal(move(run, "nonsense", edges), run);
});

test("running out of moves is recoverable with undo", () => {
  const stuck = walk("music", "harmonics", "mathematics", "curiosity");
  assert.ok(isStuck(stuck));
  assert.equal(movesLeft(stuck), 0);
  assert.equal(move(stuck, "perception", edges), stuck);
  const back = undo(stuck);
  assert.equal(here(back), "mathematics");
  assert.equal(movesLeft(back), 1);
  assert.equal(undo(startRun(challenge)).path.length, 1);
});

test("saved runs are replayed, and discarded if the graph or the data changed", () => {
  const saved = { challengeId: challenge.id, path: ["trombone", "music", "leadership"] };
  assert.equal(here(restoreRun(saved, challenges, edges)!), "leadership");
  assert.equal(restoreRun(saved, challenges, edges.filter((e) => e.id !== "listening")), null);
  assert.equal(restoreRun(saved, [], edges), null);
  for (const junk of [null, 7, "x", {}, { challengeId: challenge.id, path: "no" }, { challengeId: challenge.id, path: ["music"] }, { challengeId: challenge.id, path: ["trombone", 4] }]) {
    assert.equal(restoreRun(junk, challenges, edges), null);
  }
});

test("search needs every word, ranks titles first and forgives accents", () => {
  const items = [
    { title: "Harmonics", label: "", summary: "Notes about music", kind: "Idea", subjects: ["Music"], href: "/a/" },
    { title: "Music", label: "", summary: "Performance", kind: "Subject", subjects: ["Music"], href: "/b/" },
  ];
  assert.equal(search(items, "music")[0]!.title, "Music");
  assert.equal(search(items, "músic notes").length, 1);
  assert.deepEqual(search(items, "  "), []);
});
