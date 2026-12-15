/** Fits live content to the structure this code expects. See upgrades.ts for the rules. */
import { parse } from "yaml";
import { edgeSchema, nodeSchema } from "../src/lib/schema.ts";
import { checked, FIXTURE, parseFiles, problemsIn, Refused, split, textOf, writeFront, type Files, type History, type PastItem } from "./store.ts";
import { UPGRADES, type Upgrade } from "./upgrades.ts";

type Fields = Record<string, unknown>;
interface Retired { at: string; from: string; value: unknown }

export const schemaOf = (files: Files) => (JSON.parse(files["schema.json"] ?? '{"version":0}') as { version: number }).version;
const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);

/** Adds what is missing from `seed`, and reports anything `live` has that `seed` has no place for. */
function fit(live: unknown, seed: unknown, path: string, lost: string[]): unknown {
  if (isFields(seed) && isFields(live)) {
    for (const key of Object.keys(live)) if (!(key in seed)) lost.push(`${path}.${key}`);
    return Object.fromEntries(Object.entries(seed).map(([key, value]) => [key, key in live ? fit(live[key], value, `${path}.${key}`, lost) : value]));
  }
  if (Array.isArray(seed) && Array.isArray(live)) {
    if (live.length > seed.length) lost.push(`${path} (entries after ${seed.length})`);
    return seed.map((value, i) => (i < live.length ? fit(live[i], value, `${path}.${i + 1}`, lost) : value));
  }
  if (typeof live !== typeof seed || isFields(seed) || Array.isArray(seed) || isFields(live) || Array.isArray(live)) lost.push(`${path} (a different kind of value now)`);
  return live;
}

export function upgrade(live: Files, seed: Files, upgrades: readonly Upgrade[] = UPGRADES, now = new Date()): { files: Files; notes: string[] } {
  const from = schemaOf(live);
  if (from > upgrades.length) throw new Refused("The live content is newer than this code. Release the latest code instead.");
  const todo = upgrades.slice(from);
  const notes = todo.map((u) => `Applied: ${u.note}`);
  const retired = JSON.parse(live["retired.json"] ?? "[]") as Retired[];
  const lost: string[] = [];

  const item = (data: Fields) => todo.reduce((d, u) => u.item?.(d) ?? d, data);
  const edge = (value: Fields) => todo.reduce((e, u) => u.edge?.(e) ?? e, value);
  const pages = (copy: Record<string, Fields>, when: string) =>
    todo.reduce((c, u) => {
      const next = structuredClone(u.copy?.(c) ?? c);
      for (const path of u.retire ?? []) {
        const [section, field] = path.split(".") as [string, string?];
        const holder = field ? next[section] : next;
        const key = field ?? section;
        if (!holder || !(key in holder)) continue;
        retired.push({ at: now.toISOString(), from: `${path}${when}`, value: holder[key] });
        delete holder[key];
      }
      return next;
    }, copy);

  const files: Files = { ...live };
  const seeds = parseFiles(seed);

  // Items and connections
  for (const name of Object.keys(files).filter((f) => f.startsWith("nodes/"))) {
    const { front, body } = split(files[name]!);
    const before = parse(front) as Fields;
    const after = item(before);
    if (after !== before) files[name] = textOf.item(writeFront(front, after), body);
  }
  let edges = (JSON.parse(files["edges.json"]!) as Fields[]).map((e) => checked(edgeSchema, edge(e), "edges"));
  const isNew = (id: string) => !live[`nodes/${id}.md`];
  for (const { data } of seeds.items) {
    if (!isNew(data.id) && data.id !== FIXTURE) continue;
    files[`nodes/${data.id}.md`] = seed[`nodes/${data.id}.md`]!;
    if (isNew(data.id)) notes.push(`Added from the repository: ${data.title}`);
  }
  // A missing connection between existing items was removed on purpose. One that comes with a new item is new.
  edges = [...edges, ...seeds.edges.filter((e) => (isNew(e.from) || isNew(e.to)) && !edges.some((x) => x.id === e.id))];
  files["edges.json"] = textOf.edges(edges);
  files["challenges.json"] = seed["challenges.json"]!;

  // Page text
  const seedCopy = seeds.copy as unknown as Fields;
  const liveCopy = pages(JSON.parse(files["copy.json"]!) as Record<string, Fields>, "");
  files["copy.json"] = textOf.json(fit(liveCopy, seedCopy, "copy", lost));

  // Earlier versions change shape too, or they could never be brought back.
  const history: History = {};
  for (const [key, list] of Object.entries(JSON.parse(files["history.json"] ?? "{}") as History)) {
    const id = key.slice(key.indexOf(":") + 1);
    for (const past of list) {
      if (key.startsWith("item:")) {
        const value = past.value as PastItem;
        const data = checked(nodeSchema, item(value.data as unknown as Fields), `An earlier version of ${id}`);
        const links = value.links.map((l) => checked(edgeSchema, edge(l as unknown as Fields), `An earlier connection of ${id}`));
        (history[key] ??= []).push({ ...past, value: { data, body: value.body, links } });
      } else {
        // Upgrades may move text between pages, so each version is upgraded as if its page were the only change.
        const whole = pages({ [id]: past.value as Fields }, ` (replaced ${past.at})`);
        for (const [section, value] of Object.entries(whole)) {
          (history[`copy:${section}`] ??= []).push({ ...past, value: fit(value, seedCopy[section], `an earlier copy.${section}`, lost) as Fields });
        }
      }
    }
  }
  if (files["history.json"] || Object.keys(history).length) files["history.json"] = textOf.json(history);
  if (retired.length) files["retired.json"] = textOf.json(retired);
  files["schema.json"] = textOf.json({ version: upgrades.length });

  if (lost.length) {
    throw new Refused(`This release has no place for some existing text:\n${[...new Set(lost)].map((l) => `  • ${l.replace(/^copy\./, "")}`).join("\n")}\nAdd an entry to editor/upgrades.ts that moves it or retires it.`);
  }
  const problems = problemsIn(parseFiles(files));
  if (problems.length) throw new Refused(problems.join("\n"));
  return { files, notes };
}
