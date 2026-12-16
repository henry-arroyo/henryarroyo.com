import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { folder, readFolder } from "../../editor/local.ts";
import { KEEP, openStore } from "../../editor/store.ts";

const real = new URL("../../src/content/", import.meta.url).pathname;
let root: string;
let store: ReturnType<typeof openStore>;
const file = (name: string) => readFileSync(join(root, name), "utf8");

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "content-"));
  // Henry's own edits leave a history. The tests start without one.
  cpSync(real, root, { recursive: true, filter: (path) => !path.endsWith("history.json") });
  store = openStore(folder(root));
});
afterEach(() => rmSync(root, { recursive: true }));

async function opened(id: string) {
  const { version, items, edges } = await store.read();
  const { data, body } = items.find((i) => i.data.id === id)!;
  return { version, data: { ...data }, body, links: edges.filter((e) => e.from === id || e.to === id), isNew: false };
}

test("saving without changes leaves every item's meaning and the connections alone", async () => {
  for (const { data } of (await store.read()).items) {
    const before = await store.read();
    await store.saveItem(await opened(data.id));
    const after = await store.read();
    assert.deepEqual(after.items, before.items);
    assert.deepEqual(after.edges, before.edges);
  }
  assert.equal(file("edges.json"), readFileSync(join(real, "edges.json"), "utf8"));
});

test("an edit changes only its own line", async () => {
  const before = file("nodes/little-cities.md").split("\n");
  const item = await opened("little-cities");
  await store.saveItem({ ...item, data: { ...item.data, summary: "A new summary: with \"quotes\" and a colon." } });
  const after = file("nodes/little-cities.md").split("\n");
  assert.deepEqual(after.filter((l) => !before.includes(l)), ['summary: "A new summary: with \\"quotes\\" and a colon."']);
});

test("a new item needs a connection before it can be published", async () => {
  const { data, version } = await opened("trombone");
  const fresh = { version, body: "Words.", isNew: true, data: { ...data, id: "new-idea", title: "New idea" } };
  await assert.rejects(async () => store.saveItem({ ...fresh, links: [] }), /no published connection/);
  const link = { id: "new-link", from: "new-idea", to: "music", label: "New", relation: "perspective", explanation: "Long enough to count as a real explanation.", playable: true };
  await store.saveItem({ ...fresh, links: [link] });
  const old = readFileSync(join(real, "edges.json"), "utf8").split("\n").map((l) => l.replace(/,$/, ""));
  assert.equal(file("edges.json").split("\n").filter((l) => !old.includes(l.replace(/,$/, ""))).length, 1);
  await assert.rejects(async () => store.saveItem({ ...fresh, version: (await store.read()).version, links: [link] }), /already an item/);
});

test("refused saves write nothing", async () => {
  const item = await opened("music");
  const before = (await store.read()).version;
  const bad: [object, RegExp][] = [
    [{ data: { ...item.data, status: "draft" } }, /has to stay published/],
    [{ data: { ...item.data, summary: "Short" } }, /real sentence/],
    [{ data: { ...item.data, id: "../../escape" } }, /hyphens/],
    [{ links: item.links.filter((e) => e.id !== "listening") }, /Listening/],
    [{ version: "stale" }, /changed since/],
  ];
  for (const [change, message] of bad) await assert.rejects(async () => store.saveItem({ ...item, ...change }), message);
  const { version, copy } = await store.read();
  await assert.rejects(async () => store.saveCopy({ version, section: "about", value: { ...copy.about, heading: " " } }), /empty/);
  await assert.rejects(async () => store.saveCopy({ version, section: "constructor", value: {} }), /no such page/);
  assert.equal((await store.read()).version, before);
});

test("page text can be edited", async () => {
  const { version, copy } = await store.read();
  await store.saveCopy({ version, section: "about", value: { ...copy.about, heading: "Hello", reviewed: true } });
  assert.equal((await store.read()).copy.about!.heading, "Hello");
});

test("the canary stays out of sight", async () => {
  assert.ok(!JSON.stringify(await store.read()).includes("DRAFT-CANARY"));
  await store.saveItem(await opened("the-lab"));
  assert.match(file("edges.json"), /canary-lab/);
});

test("the last three versions are kept, newest first, and can be brought back", async () => {
  for (const title of ["One", "Two", "Three", "Four"]) {
    const item = await opened("little-cities");
    await store.saveItem({ ...item, data: { ...item.data, title } });
  }
  const titles = async () => {
    const { items, history } = await store.read();
    return [items.find((i) => i.data.id === "little-cities")!, ...history["item:little-cities"]!.map((p) => p.value as { data: { title: string } })].map((v) => v.data.title);
  };
  assert.equal(KEEP, 3);
  assert.deepEqual(await titles(), ["Four", "Three", "Two", "One"]);
  await store.restore({ version: (await store.read()).version, key: "item:little-cities", index: 2 });
  assert.deepEqual(await titles(), ["One", "Four", "Three", "Two"]);
  await assert.rejects(async () => store.restore({ version: (await store.read()).version, key: "item:music", index: 0 }), /no longer kept/);
});

test("approving something is not a new version", async () => {
  const item = await opened("music");
  await store.saveItem({ ...item, data: { ...item.data, reviewed: !item.data.reviewed } });
  const { version, copy, history } = await store.read();
  await store.saveCopy({ version, section: "about", value: { ...copy.about, reviewed: !copy.about.reviewed } });
  assert.deepEqual(history, {});
  assert.deepEqual((await store.read()).history, {});
});

test("going back never strands something connected since", async () => {
  const music = await opened("music");
  await store.saveItem({ ...music, data: { ...music.data, title: "Musik" } });
  const link = { id: "later-link", from: "later", to: "music", label: "Later", relation: "perspective", explanation: "Long enough to count as a real explanation.", playable: true };
  await store.saveItem({ version: (await store.read()).version, body: "Words.", isNew: true, data: { ...music.data, id: "later", title: "Later", kind: "idea" }, links: [link] });
  await store.restore({ version: (await store.read()).version, key: "item:music", index: 0 });
  const after = await store.read();
  assert.equal(after.items.find((i) => i.data.id === "music")!.data.title, "Music");
  assert.ok(after.edges.some((e) => e.id === "later-link"));
});

test("page text can be brought back", async () => {
  const { version, copy } = await store.read();
  await store.saveCopy({ version, section: "about", value: { ...copy.about, heading: "Hello" } });
  await store.restore({ version: (await store.read()).version, key: "copy:about", index: 0 });
  const after = await store.read();
  assert.equal(after.copy.about!.heading, copy.about!.heading);
  assert.equal((after.history["copy:about"]![0]!.value as { heading: string }).heading, "Hello");
});

test("a save is refused if the files changed underneath it", async () => {
  const storage = folder(root);
  const { files } = await storage.read();
  await assert.rejects(storage.write(files, "stale"), /changed/);
  assert.deepEqual(readFolder(root), files);
});
