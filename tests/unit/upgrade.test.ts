import assert from "node:assert/strict";
import { test } from "node:test";
import { CONTENT, readFolder } from "../../editor/local.ts";
import { parseFiles, type Files } from "../../editor/store.ts";
import { upgrade } from "../../editor/upgrade.ts";
import type { Upgrade } from "../../editor/upgrades.ts";

const seed = readFolder(CONTENT);
type Copy = Record<string, Record<string, unknown>>;
const copyOf = (files: Files) => JSON.parse(files["copy.json"]!) as Copy;
const withCopy = (files: Files, change: (copy: Copy) => void): Files => {
  const copy = copyOf(files);
  change(copy);
  return { ...files, "copy.json": JSON.stringify(copy) };
};
/** The live site after someone has written their own words, with one earlier version. */
const live = withCopy({ ...seed, "nodes/music.md": seed["nodes/music.md"]!.replace('title: "Music"', 'title: "My music"') }, (c) => { c.about!.heading = "Mine"; });
live["history.json"] = JSON.stringify({ "copy:musician": [{ at: "2026-12-01T00:00:00.000Z", value: copyOf(seed).musician }] });

test("a release with no structural change keeps every live word, and repeating it changes nothing", () => {
  const { files } = upgrade(live, seed, []);
  assert.equal(copyOf(files).about!.heading, "Mine");
  assert.match(files["nodes/music.md"]!, /My music/);
  assert.deepEqual(upgrade(files, seed, []).files, files);
});

test("new fields and new items arrive from the repository", () => {
  const old = withCopy(live, (c) => { delete c.about!.siteHeading; delete c.lists; });
  delete old["nodes/because.md"];
  old["edges.json"] = JSON.stringify((JSON.parse(old["edges.json"]!) as { from: string; id: string }[]).filter((e) => e.from !== "because" && e.id !== "shared-time"));
  const { files, notes } = upgrade(old, seed, []);
  assert.equal(copyOf(files).about!.siteHeading, copyOf(seed).about!.siteHeading);
  assert.ok(copyOf(files).lists);
  assert.deepEqual(notes, ["Added from the repository: Because"]);
  const ids = parseFiles(files).edges.map((e) => e.id);
  assert.ok(ids.includes("because-trombone"));
  assert.ok(!ids.includes("shared-time"), "a connection removed on purpose stays removed");
});

test("text with nowhere to go stops the release, until an upgrade retires or moves it", () => {
  const newer = withCopy(seed, (c) => { c.musician!.beatHeading = "New default"; delete c.musician!.rhythmHeading; delete c.musician!.rhythmText; });
  assert.throws(() => upgrade(live, newer, []), /musician\.rhythmHeading[\s\S]*musician\.rhythmText/);
  const steps: Upgrade[] = [{
    note: "Rhythm changed",
    copy: ({ musician, ...rest }) => {
      if (!musician) return rest;
      const { rhythmHeading, ...others } = musician;
      return { ...rest, musician: { ...others, beatHeading: rhythmHeading } };
    },
    retire: ["musician.rhythmText"],
  }];
  const { files } = upgrade(live, newer, steps);
  const words = copyOf(seed).musician!;
  assert.equal(copyOf(files).musician!.beatHeading, words.rhythmHeading);
  const past = parseFiles(files).history["copy:musician"]![0]!.value as Record<string, unknown>;
  assert.equal(past.beatHeading, words.rhythmHeading, "earlier versions are upgraded too");
  assert.equal((JSON.parse(files["retired.json"]!) as { value: unknown }[])[0]!.value, words.rhythmText, "retired text is kept");
  assert.deepEqual(upgrade(files, newer, steps).files, files, "each step runs once");
});

test("items the new structure can't hold stop the release, and older code can't overwrite newer content", () => {
  const odd = { ...live, "nodes/music.md": live["nodes/music.md"]!.replace("kind: domain", "kind: domain\nmood: bright") };
  assert.throws(() => upgrade(odd, seed, []), /music/);
  const { files } = upgrade(odd, seed, [{ note: "No moods", item: ({ mood: _, ...data }) => data }]);
  assert.doesNotMatch(files["nodes/music.md"]!, /mood/);
  assert.throws(() => upgrade(files, seed, []), /newer than this code/);
});
