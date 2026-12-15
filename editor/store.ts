/**
 * Everything the editor can do to the content. It works on a set of named texts, so the same code edits
 * the files on this computer and the content of the live site. Nothing is written unless the whole site would still be valid.
 */
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { isScalar, isCollection, parse, parseDocument, Scalar } from "yaml";
import { z } from "astro/zod";
import { validateGraph } from "../src/lib/graph.ts";
import { challengeSchema, edgeSchema, nodeSchema, type Edge, type NodeData } from "../src/lib/schema.ts";

export interface Item { data: NodeData; body: string }
export type Copy = Record<string, Record<string, unknown>>;
/** An earlier version of an item or a page's text, and when it was replaced. */
export interface Past { at: string; value: PastItem | Record<string, unknown> }
export interface PastItem extends Item { links: Edge[] }
export type History = Record<string, Past[]>;
export interface Content { version: string; items: Item[]; edges: Edge[]; copy: Copy; history: History }

/** File names and their text: nodes/*.md, edges.json, copy.json, challenges.json, history.json and so on. */
export type Files = Record<string, string>;
export interface Storage {
  /** `tag` identifies what was read, so a write can be refused if something else got there first. */
  read(): Promise<{ files: Files; tag: string }>;
  write(files: Files, tag: string): Promise<void>;
}
/** The message is meant for the person editing. */
export class Refused extends Error {}

export const KEEP = 3;
export const FIXTURE = "draft-canary";

export const split = (text: string) => {
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!match) throw new Refused("A content file is missing its frontmatter.");
  return { front: match[1]!, body: match[2]!.trim() };
};

export function checked<T>(schema: z.ZodType<T>, value: unknown, where: string): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new Refused(result.error.issues.map((i) => `${where}: ${i.path.join(" ") || "value"}. ${i.message}`).join("\n"));
}

/** One connection per line, spaced like the file already is. */
const line = (edge: Edge) => `  {${Object.entries(edge).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ")}}`;

/** Changes only the fields that differ, so a small edit stays a small diff. */
export function writeFront(front: string, data: Record<string, unknown>): string {
  const doc = parseDocument(front || "{}");
  if (!front) doc.contents = doc.createNode({}) as never;
  const before = (doc.toJS() ?? {}) as Record<string, unknown>;
  for (const key of new Set([...Object.keys(before), ...Object.keys(data)])) {
    const value = data[key];
    if (isDeepStrictEqual(before[key], value)) continue;
    const old = doc.get(key, true);
    if (value === undefined) doc.delete(key);
    else if (isScalar(old)) old.value = value;
    else {
      const node = doc.createNode(value);
      if (isScalar(node) && typeof value === "string" && /[^a-z-]/.test(value)) node.type = Scalar.QUOTE_DOUBLE;
      if (isCollection(node) && key !== "steps") node.flow = true;
      doc.set(key, node);
    }
  }
  return doc.toString({ lineWidth: 0 }).trim().replace(/^(\w+): \[ (.*) \]$/gm, "$1: [$2]");
}

/** Two values have the same shape when every field keeps its type. Lists may grow or shrink only if asked. */
function sameShape(before: unknown, after: unknown, path: string): void {
  if (Array.isArray(before)) {
    if (!Array.isArray(after) || after.length !== before.length) throw new Refused(`${path}: keep the same number of entries.`);
    before.forEach((b, i) => sameShape(b, after[i], `${path} ${i + 1}`));
  } else if (before && typeof before === "object") {
    if (!after || typeof after !== "object" || !isDeepStrictEqual(Object.keys(before), Object.keys(after))) throw new Refused(`${path}: fields are missing or new.`);
    for (const [k, v] of Object.entries(before)) sameShape(v, (after as Record<string, unknown>)[k], `${path} ${k}`);
  } else if (typeof before !== typeof after) throw new Refused(`${path}: wrong kind of value.`);
  else if (typeof after === "string" && !after.trim()) throw new Refused(`${path}: can’t be empty.`);
}

export const versionOf = (files: Files) =>
  createHash("sha256").update(JSON.stringify(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)))).digest("hex");

export interface Parsed { items: Item[]; edges: Edge[]; copy: Copy; history: History; challenges: unknown }

export const textOf = {
  item: (front: string, body: string) => `---\n${front}\n---\n\n${body.trim()}\n`,
  edges: (edges: Edge[]) => `[\n${edges.map(line).join(",\n")}\n]\n`,
  json: (value: unknown) => `${JSON.stringify(value, null, 2)}\n`,
};

export function parseFiles(files: Files): Parsed {
  const json = (name: string, fallback?: string) => JSON.parse(files[name] ?? fallback ?? "") as unknown;
  const items = Object.keys(files).filter((f) => /^nodes\/.+\.md$/.test(f)).sort().map((name): Item => {
    const { front, body } = split(files[name]!);
    const id = name.slice(6, -3);
    const data = checked(nodeSchema, parse(front), id);
    if (data.id !== id) throw new Refused(`${name}: the file name should match its ID, "${data.id}".`);
    return { data, body };
  });
  return {
    items,
    edges: checked(z.array(edgeSchema), json("edges.json"), "edges"),
    copy: json("copy.json") as Copy,
    history: json("history.json", "{}") as History,
    challenges: json("challenges.json"),
  };
}

export function problemsIn({ items, edges, challenges }: Pick<Parsed, "items" | "edges" | "challenges">): string[] {
  return validateGraph({ nodes: items.map((i) => i.data), edges, challenges: checked(z.array(challengeSchema), challenges, "challenges") });
}

const pair = (e: Pick<Edge, "from" | "to">) => [e.from, e.to].sort().join(" ");
const touches = (id: string) => (e: Edge) => e.from === id || e.to === id;
/** Approval is a note to self, not a change worth a version. */
const words = (value: object) => {
  const { reviewed: _, ...rest } = value as { reviewed?: unknown };
  return rest;
};

export function openStore(storage: Storage, now = () => new Date()) {
  async function load() {
    const { files, tag } = await storage.read();
    return { files, tag, version: versionOf(files), ...parseFiles(files) };
  }
  type Loaded = Awaited<ReturnType<typeof load>>;

  async function current(version: string) {
    const was = await load();
    if (was.version !== version) throw new Refused("The content changed since this page loaded. Copy anything you typed, then reload.");
    return was;
  }
  /** Puts the replaced version first and keeps the newest few. `drop` is the one being brought back, so nothing is listed twice. */
  function remember(history: History, key: string, value: Past["value"], drop?: number): History {
    const older = (history[key] ?? []).filter((_, i) => i !== drop);
    return { ...history, [key]: [{ at: now().toISOString(), value }, ...older].slice(0, KEEP) };
  }

  async function putItem(was: Loaded, node: NodeData, raw: Record<string, unknown>, body: string, mine: Edge[], drop?: number) {
    const before = was.items.find((i) => i.data.id === node.id);
    const edges = [
      ...was.edges.flatMap((e) => {
        if (!touches(node.id)(e)) return [e];
        const kept = mine.find((m) => m.id === e.id);
        // The fixture's connection is hidden from the editor, so it can't have been removed on purpose.
        return kept ? [kept] : touches(FIXTURE)(e) ? [e] : [];
      }),
      ...mine.filter((m) => !was.edges.some((e) => e.id === m.id && touches(node.id)(e))),
    ];
    const items = [...was.items.filter((i) => i !== before), { data: node, body: body.trim() }];
    const problems = problemsIn({ items, edges, challenges: was.challenges });
    if (problems.length > 0) throw new Refused(problems.join("\n"));

    const name = `nodes/${node.id}.md`;
    const files = { ...was.files, [name]: textOf.item(writeFront(before ? split(was.files[name]!).front : "", raw), body) };
    if (!isDeepStrictEqual(edges, was.edges)) files["edges.json"] = textOf.edges(edges);
    if (before) {
      const old: PastItem = { ...before, links: was.edges.filter((e) => touches(node.id)(e) && !touches(FIXTURE)(e)) };
      const links = edges.filter((e) => touches(node.id)(e) && !touches(FIXTURE)(e));
      const changed = !isDeepStrictEqual([words(old.data), old.body, old.links], [words(node), body.trim(), links]);
      if (changed) files["history.json"] = textOf.json(remember(was.history, `item:${node.id}`, old, drop));
    }
    await storage.write(files, was.tag);
  }

  async function putCopy(was: Loaded, section: string, value: Record<string, unknown>, drop?: number) {
    const old = was.copy[section];
    if (!old || !Object.hasOwn(was.copy, section)) throw new Refused("There is no such page.");
    sameShape(old, value, section);
    const files = { ...was.files, "copy.json": textOf.json({ ...was.copy, [section]: value }) };
    if (!isDeepStrictEqual(words(old), words(value))) files["history.json"] = textOf.json(remember(was.history, `copy:${section}`, old, drop));
    await storage.write(files, was.tag);
  }

  return {
    async read(): Promise<Content> {
      const { version, items, edges, copy, history } = await load();
      return { version, items: items.filter((i) => i.data.id !== FIXTURE), edges: edges.filter((e) => !touches(FIXTURE)(e)), copy, history };
    },

    /** `links` is the full list of connections touching this item. */
    async saveItem({ version, data, body, links, isNew }: { version: string; data: unknown; body: string; links: unknown; isNew: boolean }) {
      const was = await current(version);
      const node = checked(nodeSchema, data, "This item");
      if (node.id === FIXTURE) throw new Refused("That file is a test fixture.");
      const exists = was.items.some((i) => i.data.id === node.id);
      if (isNew && exists) throw new Refused(`There is already an item called "${node.id}". Change the title.`);
      if (!isNew && !exists) throw new Refused("That item no longer exists.");
      const mine = checked(z.array(edgeSchema), links, "Connections");
      if (mine.some((e) => !touches(node.id)(e))) throw new Refused("A connection here doesn’t touch this item.");
      await putItem(was, node, data as Record<string, unknown>, String(body), mine);
    },

    async saveCopy({ version, section, value }: { version: string; section: string; value: Record<string, unknown> }) {
      await putCopy(await current(version), section, value);
    },

    /**
     * Brings back an earlier version, and keeps the present one as the newest earlier version.
     * An item stays published or not as it is now, and keeps connections made since, so going back never strands another item.
     */
    async restore({ version, key, index }: { version: string; key: string; index: number }) {
      const was = await current(version);
      const past = Object.hasOwn(was.history, key) ? was.history[key]![index] : undefined;
      if (!past) throw new Refused("That version is no longer kept.");
      const [type, id] = key.split(":") as [string, string];
      if (type === "copy") return putCopy(was, id, { ...(past.value as Record<string, unknown>), reviewed: false }, index);

      const now = was.items.find((i) => i.data.id === id);
      if (!now) throw new Refused("That item no longer exists.");
      const { data, body, links } = past.value as PastItem;
      const raw: Record<string, unknown> = { ...data, status: now.data.status };
      delete raw.reviewed;
      if (raw.order === 100) delete raw.order;
      const ids = new Set(was.items.map((i) => i.data.id));
      const present = was.edges.filter((e) => touches(id)(e) && !touches(FIXTURE)(e));
      const usable = links.filter((l) => ids.has(l.from) && ids.has(l.to));
      const mine = [
        ...present.map((e) => usable.find((l) => l.id === e.id && pair(l) === pair(e)) ?? e),
        ...usable.filter((l) => !was.edges.some((e) => e.id === l.id || pair(e) === pair(l))),
      ];
      await putItem(was, checked(nodeSchema, raw, "That version"), raw, body, mine, index);
    },
  };
}
export type Store = ReturnType<typeof openStore>;
