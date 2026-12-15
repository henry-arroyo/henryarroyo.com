import { fill, h } from "../src/scripts/dom.ts";
import { domainInfo, kindInfo, lensInfo, pathOf, relationInfo } from "../src/lib/lenses.ts";
import { DOMAINS, KINDS, LENSES, RELATIONS, type Domain, type Kind } from "../src/lib/vocabulary.ts";
import type { Edge, NodeData } from "../src/lib/schema.ts";
import { signIn, signOut, withToken } from "./auth.ts";
import type { Reply } from "./api.ts";
import type { Item, PastItem } from "./store.ts";

const root = document.getElementById("editor")!;
/** Set on the live site. On this computer the dev server answers and there is nothing to sign in to. */
const { api = "", clientId = "", login = "" } = root.dataset;
const live = api !== "";

const progress = h("p", { class: "meta", role: "status" });
const find = h("input", { type: "search", placeholder: "Find", "aria-label": "Find" });
const index = h("div");
const site = h("div", { class: "site" });
const side = h("nav", { class: "side", "aria-label": "Content" },
  h("div", { class: "top" }, h("h1", {}, "Edit"), h("button", { type: "button", class: "button", onClick: () => { if (leave()) { dirty = false; create(); } } }, "New")),
  site, progress, h("div", { class: "find" }, find), index);
const main = h("main", { tabindex: "-1" });
const previewNote = h("p", { class: "meta" });
const preview = h("iframe", { title: "Preview of the page" });

/** The order things appear in the list. */
const pages: Record<string, { name: string; href: string }> = {
  about: { name: "About", href: "/about/" },
  explorer: { name: "Explorer front page", href: "/?lens=explorer" },
  professional: { name: "Professional front page", href: "/?lens=professional" },
  engineer: { name: "Engineer front page", href: "/?lens=engineer" },
  musician: { name: "Musician front page", href: "/?lens=musician" },
  lists: { name: "Introductions to each list", href: "/stories/" },
};
const kindOrder: Kind[] = ["essay", "question", "experience", "project", "recording", "domain", "idea", "experiment"];

let content: Reply;
let open = "";
let dirty = false;
let save: (() => Promise<boolean>) | null = null;

type Read<T> = { el: HTMLElement; read: () => T };
const changed = () => { dirty = true; };

function field(label: string, input: HTMLElement, hint?: string) {
  return h("label", { class: "field" }, h("b", {}, label), input, hint && h("small", {}, hint));
}
function text(label: string, value: string | undefined, { hint, rows, long }: { hint?: string; rows?: boolean; long?: boolean } = {}): Read<string> {
  const input = rows || long ? h("textarea", { class: long && "long" }) : h("input", { type: "text" });
  input.value = value ?? "";
  return { el: field(label, input, hint), read: () => input.value.trim() };
}
function choice<T extends string>(label: string, value: T, options: [T, string][], hint?: string): Read<T> & { input: HTMLSelectElement } {
  const input = h("select", {}, ...options.map(([v, name]) => h("option", { value: v }, name)));
  input.value = value;
  return { el: field(label, input, hint), read: () => input.value as T, input };
}
function checks<T extends string>(label: string, value: readonly T[], options: [T, string][]): Read<T[]> {
  const boxes = options.map(([v, name]) => {
    const box = h("input", { type: "checkbox", value: v });
    box.checked = value.includes(v);
    return { box, el: h("label", {}, box, name) };
  });
  return { el: h("fieldset", {}, h("legend", {}, label), h("div", { class: "checks" }, ...boxes.map((b) => b.el))), read: () => boxes.filter((b) => b.box.checked).map((b) => b.box.value as T) };
}
/** Entries that can be added and removed. */
function many<T>(title: string, values: T[], make: (value?: T) => Read<T>, add: string): Read<T[]> {
  let rows: Read<T>[] = [];
  const list = h("div");
  const put = (value?: T) => {
    const row = make(value);
    const box = h("div", { class: "entry" }, row.el, h("button", { type: "button", class: "button", onClick: () => { rows = rows.filter((r) => r !== row); box.remove(); changed(); } }, "Remove"));
    rows.push(row);
    list.append(box);
    return box;
  };
  values.forEach((v) => put(v));
  const button = h("button", { type: "button", class: "button", onClick: () => { put().querySelector<HTMLElement>("input, select, textarea")?.focus(); changed(); } }, add);
  return { el: h("fieldset", { class: "set" }, h("legend", {}, title), list, button), read: () => rows.map((r) => r.read()) };
}

const slug = (title: string) =>
  title.toLowerCase().normalize("NFD").replace(/[̀-ͯ'’ʻ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Click to place a star. The number fields do the same job by keyboard. */
function place(node: NodeData) {
  const ns = "http://www.w3.org/2000/svg";
  const make = (tag: string, attributes: Record<string, string | number>) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, String(v));
    return el;
  };
  const svg = make("svg", { viewBox: "-20 -20 1040 740", class: "sky", "aria-hidden": "true" }) as SVGSVGElement;
  for (const { data } of content.items) {
    if (data.id === node.id) continue;
    svg.append(make("circle", { cx: data.map.x, cy: data.map.y, r: data.kind === "domain" ? 8 : 5, fill: `var(--star-${data.domains[0]})` }));
    const name = make("text", { x: data.map.x + 12, y: data.map.y + 6 });
    name.textContent = data.label ?? data.title;
    if (data.kind === "domain" || data.kind === "idea") svg.append(name);
  }
  const me = make("circle", { r: 13, class: "me" });
  svg.append(me);
  const number = (value: number, min: number, max: number, step = 1) => {
    const input = h("input", { type: "number", min, max, step });
    input.value = String(value);
    return input;
  };
  const x = number(node.map.x, 0, 1000);
  const y = number(node.map.y, 0, 700);
  const z = number(node.map.z, -1, 1, 0.05);
  const side = choice("Name sits", node.map.side, [["right", "to the right"], ["left", "to the left"], ["above", "above"], ["below", "below"]]);
  const move = () => { me.setAttribute("cx", x.value); me.setAttribute("cy", y.value); };
  x.addEventListener("input", move);
  y.addEventListener("input", move);
  svg.addEventListener("click", (event) => {
    const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
    x.value = String(Math.round(Math.min(1000, Math.max(0, at.x))));
    y.value = String(Math.round(Math.min(700, Math.max(0, at.y))));
    move();
    changed();
  });
  move();
  const el = h("div", {}, h("div", { class: "two" }, field("Across", x), field("Down", y), field("Depth", z, "For the 3D view, from -1 to 1"), side.el));
  el.prepend(svg);
  return { el, read: () => ({ x: Number(x.value), y: Number(y.value), z: Number(z.value), side: side.read() }) };
}

function connection(id: string, edge?: Edge): Read<Edge> {
  const others = content.items.filter((i) => i.data.id !== id).sort((a, b) => a.data.title.localeCompare(b.data.title));
  const far = edge ? (edge.from === id ? edge.to : edge.from) : "";
  const to = choice("Connects to", far, [["", "Choose one"], ...others.map((i): [string, string] => [i.data.id, i.data.status === "published" ? i.data.title : `${i.data.title} (not published)`])]);
  const label = text("Name of the connection", edge?.label);
  const relation = choice("What kind of claim is it?", edge?.relation ?? "perspective", RELATIONS.map((r) => [r, `${relationInfo[r].name}: ${relationInfo[r].line}`]));
  const why = text("Why they belong together", edge?.explanation, { rows: true, hint: "At least 40 characters." });
  return {
    el: h("div", {}, h("div", { class: "two" }, to.el, label.el), relation.el, why.el),
    read: () => {
      const end = to.read();
      if (!end) throw new Error("Choose what each connection connects to, or remove it.");
      const taken = new Set(content.edges.map((e) => e.id));
      let fresh = `${id}-${end}`;
      while (!edge && taken.has(fresh)) fresh += "-2";
      const words = { label: label.read(), explanation: why.read(), relation: relation.read() };
      return edge
        ? { ...edge, ...words, from: edge.from === id ? id : end, to: edge.from === id ? end : id }
        : { id: fresh, from: id, to: end, ...words, playable: true, reading: id };
    },
  };
}

// ── Forms ────────────────────────────────────────────────

const when = (at: string) => new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Every piece of text in a value, with a name for each, so an old version can be read before it is brought back. */
function reading(value: unknown, name = ""): HTMLElement[] {
  if (typeof value === "string") return value ? [h("dt", {}, name), h("dd", {}, value)] : [];
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([k, v]) => reading(v, Array.isArray(value) ? `${name} ${Number(k) + 1}` : `${name ? `${name}, ` : ""}${words(k).toLowerCase()}`));
}

function earlier(key: string): HTMLElement {
  const list = content.history[key] ?? [];
  return h("fieldset", { class: "set", "data-earlier": true }, h("legend", {}, "Earlier versions"),
    h("p", { class: "hint" }, list.length ? "The last three are kept. Bringing one back keeps what you have now as an earlier version." : "None yet. Each time you save a change, the version it replaces is kept here."),
    ...list.map(({ at, value }, i) => {
      const text = key.startsWith("item:")
        ? (({ data, body, links }: PastItem) => ({ title: data.title, label: data.label, summary: data.summary, text: body, view: data.view, objection: data.objection, connections: links.map((l) => `${l.label}: ${l.explanation}`) }))(value as PastItem)
        : value;
      return h("details", { class: "entry" }, h("summary", {}, `Replaced ${when(at)}`), h("dl", {}, ...reading(text)),
        h("button", { type: "button", class: "button", onClick: () => void bringBack(key, i) }, "Bring this back"));
    }));
}
function redrawEarlier(key: string) {
  main.querySelector("[data-earlier]")?.replaceWith(earlier(key));
}
async function bringBack(key: string, at: number) {
  if (dirty && !confirm("You have unsaved changes here. Bringing back an earlier version discards them. Continue?")) return;
  const id = key.slice(5);
  let result = "Brought back. The version it replaced is under Earlier versions.";
  try {
    content = await ask("restore", { version: content.version, key, index: at });
    if (key.startsWith("item:")) editItem(content.items.find((i) => i.data.id === id)!);
    else editCopy(id);
  } catch (error) {
    result = `Not changed.\n${error instanceof Error ? error.message : String(error)}`;
  }
  main.querySelector(".said")!.textContent = result;
  main.scrollTop = 0;
}

/** The whole site's state, and the button that makes saved changes public. */
let timer = 0;
function showSite() {
  clearTimeout(timer);
  const says = {
    local: "Editing the copy on this computer. The live site has its own.",
    live: "Everything saved is live.",
    changed: "You have saved changes that aren’t live yet.",
    publishing: "Publishing. This takes a minute or two, and you can keep editing.",
    failed: "The last publish didn’t work. The site is still showing the version before it, and your changes are saved.",
  }[content.state];
  fill(site, h("p", { class: "meta", role: "status" }, says),
    live && h("div", {},
      h("button", { type: "button", class: "button is-primary", disabled: !["changed", "failed"].includes(content.state), onClick: () => void publish() }, "Publish"),
      h("button", { type: "button", class: "button", onClick: () => { if (leave()) { dirty = false; signOut({ clientId, login }); } } }, "Sign out")));
  if (content.state === "publishing") timer = window.setTimeout(() => void check(), 8000);
}
async function publish() {
  const say = (text: string) => site.querySelector("p")!.textContent = text;
  if (dirty && !confirm("You have unsaved changes on this page. Publish only what you’ve saved?")) return;
  try {
    content.state = (await ask("publish", {})).state;
    showSite();
  } catch (error) {
    say(error instanceof Error ? error.message : String(error));
  }
}
/** Only the state is taken: the form on screen still belongs to the content it was opened with. */
async function check() {
  const before = content.state;
  content.state = (await ask("").catch(() => content)).state;
  showSite();
  if (before === "publishing" && content.state === "live" && preview.src) preview.src = preview.src;
}

/** Title bar, message line and the save buttons shared by both forms. */
function show(title: string, key: string | null, reviewed: boolean, parts: HTMLElement[], send: (reviewed: boolean) => Promise<Reply>, after: () => void) {
  const said = h("p", { class: "said", role: "status" });
  const read = h("input", { type: "checkbox" });
  read.checked = reviewed;
  save = async () => {
    said.className = "said";
    said.textContent = "Saving…";
    try {
      content = await send(read.checked);
      dirty = false;
      said.textContent = "Saved.";
      after();
      return true;
    } catch (error) {
      said.className = "said is-bad";
      said.textContent = `Not saved.\n${error instanceof Error ? error.message : String(error)}`;
      main.scrollTop = 0;
      return false;
    }
  };
  fill(
    main,
    h("header", {}, h("h2", {}, title), h("label", { class: "read" }, read, "I’ve approved this"), h("button", { type: "button", class: "button is-primary", onClick: () => void save?.() }, "Save")),
    said,
    ...parts,
    key && earlier(key),
    h("footer"),
  );
  dirty = false;
  main.scrollTop = 0;
  list();
}

async function ask(action: string, value?: unknown): Promise<Reply> {
  const options: RequestInit = value === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) };
  const response = live ? await withToken(`${api}/edit${action && `/${action}`}`, options, { clientId, login }) : await fetch(`/edit/api/${action && `${action}/`}`, options);
  const result = (await response.json().catch(() => ({}))) as Reply & { error?: string };
  if (!response.ok) throw new Error(result.error ?? "Something went wrong. Nothing was saved.");
  return result;
}

function look(href: string | null) {
  previewNote.textContent = !href ? "Drafts and private items have no page." : live ? "The live page. Saved changes show here after you publish." : "The page as last saved";
  preview.hidden = href === null;
  preview.dataset.want = "";
  if (href) void arrive(href);
}

/** A page that was just created takes the dev server a moment. Wait for it instead of showing its error. */
async function arrive(href: string) {
  preview.dataset.want = href;
  for (let tries = 0; tries < 12; tries += 1) {
    if (tries > 0 || preview.src) await new Promise((done) => setTimeout(done, 400));
    if (preview.dataset.want !== href) return;
    if ((await fetch(href).catch(() => null))?.ok) break;
  }
  if (preview.dataset.want === href) preview.src = href;
}

function editItem(item: Item, isNew = false) {
  const n = item.data;
  open = isNew ? "new" : `item:${n.id}`;
  const is = (kind: Kind) => n.kind === kind;
  const title = text("Title", n.title);
  const label = text("Short name", n.label, { hint: "Optional. Used on the map when the title is long." });
  const summary = text("Summary", n.summary, { rows: true, hint: "Appears on the map, in lists and in search." });
  const body = text("Text", item.body, { long: true, hint: "Leave a blank line between paragraphs. ## starts a heading, *stars* make italics, and [words](/stories/little-cities/) makes a link." });
  const view = is("question") ? text("Where I lean", n.view, { rows: true }) : null;
  const objection = is("question") ? text("The strongest objection", n.objection, { rows: true }) : null;
  const organization = is("experience") ? text("Organization", n.organization) : null;
  const start = is("experience") ? text("Started", n.start, { hint: "2018 or 2018-05" }) : null;
  const end = is("experience") ? text("Ended", n.end, { hint: "Leave empty if it’s current" }) : null;
  const steps = is("experience")
    ? many("Titles held there", n.steps ?? [], (s): Read<{ title: string; start: string; end?: string }> => {
        const [t, a, b] = [text("Title", s?.title), text("Started", s?.start), text("Ended", s?.end)];
        return { el: h("div", {}, t.el, h("div", { class: "two" }, a.el, b.el)), read: () => ({ title: t.read(), start: a.read(), ...(b.read() && { end: b.read() }) }) };
      }, "Add a title")
    : null;
  const soundcloud = is("recording") ? text("SoundCloud address", n.soundcloud, { hint: "Paste it from the track’s page, without anything after a question mark." }) : null;
  const length = is("recording") ? text("Length", n.length, { hint: "Like 0:43" }) : null;
  const status = choice("Status", n.status, [["published", "Published"], ["draft", "Draft"], ["private", "Private"]], "Only published items leave this computer in a build. All of them are still stored in the repository.");
  const mainDomain = choice<Domain>("Main subject", n.domains[0]!, DOMAINS.map((d) => [d, domainInfo[d]]), "Sets the color of the star.");
  const domains = checks("Also about", n.domains.slice(1), DOMAINS.map((d) => [d, domainInfo[d]]));
  const lenses = checks("Emphasize in these lenses", n.lenses, LENSES.map((l) => [l, lensInfo[l].name]));
  const order = text("Place in lists", String(n.order), { hint: "Lower numbers come first." });
  const map = place(n);
  const source = text("Where the facts came from", n.provenance, { rows: true, hint: "For your records. Never published." });
  const id = () => (isNew ? slug(title.read()) : n.id);
  let links = content.edges.filter((e) => e.from === n.id || e.to === n.id);
  // A new item has no ID until it has a title, so its connections are made from a placeholder.
  const connections = many("Connections", links, (e) => connection(n.id, e), "Add a connection");

  const parts = [
    title.el, label.el, summary.el, body.el, view?.el, objection?.el,
    organization?.el, start && end && h("div", { class: "two" }, start.el, end.el), steps?.el, soundcloud?.el, length?.el,
    connections.el,
    h("fieldset", { class: "set" }, h("legend", {}, "Where it appears"), status.el, mainDomain.el, domains.el, lenses.el, order.el, map.el),
    h("fieldset", { class: "set" }, h("legend", {}, "Source"), source.el),
  ].filter((p): p is HTMLElement => Boolean(p));

  show(isNew ? `New ${kindInfo[n.kind].one.toLowerCase()}` : n.title, isNew ? null : `item:${n.id}`, n.reviewed ?? false, parts, async (reviewed) => {
    const real = id();
    if (!real) throw new Error("Give it a title first.");
    links = connections.read().map((e) => (isNew ? { ...e, id: `${real}-${e.to}`, from: real, reading: real } : e));
    const optional = (key: string, f: Read<string> | null) => (f ? { [key]: f.read() || undefined } : {});
    const data = {
      ...n,
      id: real,
      title: title.read(), ...optional("label", label), summary: summary.read(),
      domains: [mainDomain.read(), ...domains.read().filter((d) => d !== mainDomain.read())],
      lenses: lenses.read(), status: status.read(), map: map.read(),
      ...optional("view", view), ...optional("objection", objection),
      ...optional("organization", organization), ...optional("start", start), ...optional("end", end),
      ...(steps && { steps: steps.read().length ? steps.read() : undefined }),
      ...optional("soundcloud", soundcloud), ...optional("length", length),
      provenance: source.read(),
      order: Number(order.read()) === 100 ? undefined : Number(order.read()),
      reviewed: reviewed || undefined,
    };
    return ask("item", { version: content.version, data, body: body.read(), links, isNew });
  }, () => {
    const saved = content.items.find((i) => i.data.id === id())!;
    if (isNew) editItem(saved);
    else { item = saved; redrawEarlier(`item:${n.id}`); list(); look(saved.data.status === "published" ? pathOf(saved.data) : null); }
  });
  look(!isNew && n.status === "published" ? pathOf(n) : null);
}

const words = (key: string) => {
  const spaced = key.replace(/([A-Z])/g, " $1").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};
const special: Record<string, string> = { body: "Text", href: "Links to", siteHeading: "Second heading", siteBody: "Second text", ...Object.fromEntries(KINDS.map((k) => [k, kindInfo[k].many])) };

/** Builds fields for any nested value made of text. */
function tree(key: string, value: unknown): Read<unknown> {
  const label = special[key] ?? words(key);
  if (typeof value === "string") return text(label, value, { rows: value.length > 60, long: key === "body" || key === "siteBody", hint: value.includes("](") ? "[words](/about/) makes a link." : undefined });
  const entries = Object.entries(value as object).map(([k, v]) => [k, tree(Array.isArray(value) ? `${k === "0" ? "First" : `Number ${Number(k) + 1}`}` : k, v)] as const);
  const el = h("fieldset", { class: "set" }, h("legend", {}, label), ...entries.map(([, f]) => h("div", {}, f.el)));
  return { el, read: () => (Array.isArray(value) ? entries.map(([, f]) => f.read()) : Object.fromEntries(entries.map(([k, f]) => [k, f.read()]))) };
}

function editCopy(section: string) {
  open = `copy:${section}`;
  const page = pages[section] ?? { name: words(section), href: "/" };
  const { reviewed, ...value } = content.copy[section]!;
  const fields = Object.entries(value).map(([k, v]) => [k, tree(k, v)] as const);
  show(page.name, `copy:${section}`, Boolean(reviewed), fields.map(([, f]) => f.el), (ok) =>
    ask("copy", { version: content.version, section, value: { reviewed: ok, ...Object.fromEntries(fields.map(([k, f]) => [k, f.read()])) } }),
  () => { redrawEarlier(`copy:${section}`); list(); look(page.href); });
  look(page.href);
}

function create() {
  open = "new";
  const kind = choice<Kind>("What is it?", "essay", kindOrder.filter((k) => k !== "domain").map((k) => [k, kindInfo[k].one]));
  save = null;
  fill(main, h("header", {}, h("h2", {}, "Something new")), h("p", { class: "said" }), kind.el, h("button", {
    type: "button", class: "button is-primary",
    onClick: () => editItem({
      body: "",
      data: {
        id: "new-item", kind: kind.read(), title: "", summary: "", domains: [kind.read() === "recording" ? "music" : "curiosity"], lenses: kind.read() === "recording" ? ["explorer", "musician", "performer"] : ["explorer"], status: "draft",
        map: { x: 500, y: 350, z: 0, side: "right" }, order: 100, reviewed: true, provenance: "Written by Henry in the editor.",
      },
    }, true),
  }, "Continue"));
  look(null);
  list();
}

// ── List ─────────────────────────────────────────────────

const leave = () => !dirty || confirm("Leave without saving your changes?");

function list() {
  const want = find.value.trim().toLowerCase();
  const row = (key: string, name: string, read: boolean, note: string, go: () => void) =>
    name.toLowerCase().includes(want) &&
    h("li", {}, h("button", { type: "button", class: read && "is-read", "aria-current": open === key && "true", onClick: () => { if (leave()) { dirty = false; go(); } } }, name, h("span", { class: "visually-hidden" }, read ? "approved" : "not approved yet"), note && h("i", {}, note)));
  const group = (name: string, rows: (HTMLElement | false)[]) => rows.some(Boolean) && h("section", {}, h("h2", {}, name), h("ul", {}, ...rows));
  showSite();
  const top = side.scrollTop;
  fill(
    index,
    group("Pages", Object.entries(content.copy).map(([id, c]) => row(`copy:${id}`, pages[id]?.name ?? words(id), Boolean(c.reviewed), "", () => editCopy(id)))),
    ...kindOrder.map((kind) =>
      group(kindInfo[kind].many, content.items.filter((i) => i.data.kind === kind).sort((a, b) => a.data.order - b.data.order || a.data.title.localeCompare(b.data.title))
        .map(({ data }) => row(`item:${data.id}`, data.kind === "experience" ? `${data.title}, ${data.organization}` : data.title, Boolean(data.reviewed), data.status === "published" ? "" : data.status, () => editItem(content.items.find((i) => i.data.id === data.id)!))))),
  );
  side.scrollTop = top;
  const all = [...Object.values(content.copy), ...content.items.map((i) => i.data)];
  progress.textContent = `${all.filter((x) => x.reviewed).length} of ${all.length} approved`;
}

main.addEventListener("input", changed);
find.addEventListener("input", list);
addEventListener("beforeunload", (event) => { if (dirty) event.preventDefault(); });
addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === "s") { event.preventDefault(); void save?.(); }
});

async function begin() {
  if (root.hasAttribute("data-unset")) return fill(root, h("p", { class: "gate" }, "The editor isn’t set up on this copy of the site."));
  // Sign-in accepts one address only.
  if (location.hostname.startsWith("www.")) return location.replace(`https://${location.hostname.slice(4)}/edit/`);
  if (live && !(await signIn({ clientId, login }))) return; // On its way to the sign-in page.
  content = await ask("");
  fill(root, side, main, h("section", { class: "preview", "aria-label": "Preview" }, previewNote, preview));
  editCopy("about");
}
begin().catch((error) => fill(root, h("div", { class: "gate" }, h("p", {}, error instanceof Error ? error.message : String(error)),
  live && h("button", { type: "button", class: "button", onClick: () => signOut({ clientId, login }) }, "Sign in again"))));
