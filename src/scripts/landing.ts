import { edgesOf, otherEnd } from "../lib/graph.ts";
import { domainInfo, kindInfo, relationInfo } from "../lib/lenses.ts";
import type { PublicGraph } from "../lib/public.ts";
import type { Domain } from "../lib/schema.ts";
import { fill, h } from "./dom.ts";
import { startGame } from "./game.ts";
import { currentLens, refreshLens } from "./lens.ts";
import { StarMap } from "./map.ts";
import { discover, isStill } from "./prefs.ts";

type Selection = { type: "node" | "edge"; id: string } | null;

const stage = document.querySelector<HTMLElement>("[data-stage]")!;
const graph = JSON.parse(document.querySelector("#graph")!.textContent!) as PublicGraph;
const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
const edgeById = new Map(graph.edges.map((e) => [e.id, e]));
const intro = stage.querySelector<HTMLElement>("[data-intro]")!;
const panel = stage.querySelector<HTMLElement>("[data-detail]")!;
const carried = document.querySelector<HTMLElement>("[data-carried]")!;

/** IDs in the URL may be stale or wrong. Anything unknown means no selection. */
function selectionFromUrl(): Selection {
  const params = new URLSearchParams(location.search);
  const node = params.get("node");
  const edge = params.get("edge");
  if (node && nodeById.has(node)) return { type: "node", id: node };
  if (edge && edgeById.has(edge)) return { type: "edge", id: edge };
  return null;
}

let selection = selectionFromUrl();

const map = new StarMap(stage, graph, {
  node: (id) => (currentLens() === "performer" ? game.choose(id) : select({ type: "node", id }, true)),
  edge: (id) => {
    if (currentLens() === "performer") game.chooseEdge(id);
    else select({ type: "edge", id }, true);
  },
  escape: () => currentLens() === "explorer" && select(null),
});
const game = startGame(stage.querySelector<HTMLElement>("[data-game]")!, graph, map);

function select(next: Selection, focusPanel = false) {
  selection = next;
  const url = new URL(location.href);
  url.searchParams.delete("node");
  url.searchParams.delete("edge");
  if (next) url.searchParams.set(next.type, next.id);
  if (url.href !== location.href) history.pushState(null, "", url);
  render();
  if (focusPanel) panel.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  // On a phone the words sit below the chart.
  if (next && panel.getBoundingClientRect().top > innerHeight * 0.8) {
    panel.scrollIntoView({ block: "center", behavior: isStill() ? "instant" : "smooth" });
  }
}

const icon = (name: "arrow" | "back") => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  for (const [k, v] of Object.entries({ class: "icon", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, v);
  path.setAttribute("d", name === "arrow" ? "M3 12h17M14 6l6 6-6 6" : "M21 12H4M10 6l-6 6 6 6");
  svg.append(path);
  return svg;
};

const wholeMap = () =>
  h("button", { type: "button", class: "action back", onClick: () => {
    select(null);
    intro.querySelector<HTMLElement>("a")?.focus({ preventScroll: true });
  } }, icon("back"), h("span", {}, "Whole map"));

function renderNode(id: string) {
  const node = nodeById.get(id)!;
  const links = edgesOf(graph.edges, id);
  fill(panel, 
    wholeMap(),
    h("p", { class: "meta" }, kindInfo[node.kind].one),
    h("h2", { class: "display", tabindex: "-1" }, node.title),
    h("p", { class: "lead" }, node.summary),
    h("p", {}, h("a", { class: "action", href: node.href }, h("span", {}, "Read more"), icon("arrow"))),
    h("h3", {}, "Connects to"),
    h("ul", {}, ...links.map((edge) => {
      const row = h("button", { type: "button", class: "link-row", onClick: () => select({ type: "edge", id: edge.id }, true) },
        h("span", { class: "to" }, nodeById.get(otherEnd(edge, id))!.label),
        h("span", { class: "via" }, edge.label));
      row.addEventListener("pointerenter", () => map.hint(edge.id));
      row.addEventListener("pointerleave", () => map.hint(null));
      row.addEventListener("focus", () => map.hint(edge.id));
      row.addEventListener("blur", () => map.hint(null));
      return h("li", {}, row);
    })),
  );
}

function renderEdge(id: string) {
  const edge = edgeById.get(id)!;
  const ends = [nodeById.get(edge.from)!, nodeById.get(edge.to)!];
  const reading = edge.reading ? nodeById.get(edge.reading) : undefined;
  fill(panel, 
    wholeMap(),
    h("p", { class: "meta" }, `${ends[0]!.label} and ${ends[1]!.label}`),
    h("h2", { class: "display", tabindex: "-1" }, edge.label),
    h("p", { class: "explain" }, edge.explanation),
    h("p", { class: "meta", style: "margin-top:1rem" }, `${relationInfo[edge.relation].name}. ${relationInfo[edge.relation].line}.`),
    h("div", { class: "ends" }, ...ends.map((n) =>
      h("button", { type: "button", class: "button", onClick: () => select({ type: "node", id: n.id }, true) }, n.label))),
    reading && h("div", {}, h("h3", {}, "Read next"), h("a", { class: "link-row", href: reading.href, style: "text-decoration:none" },
      h("span", { class: "to" }, reading.title), icon("arrow"))),
  );
}

/** In the other lenses a chosen subject stays chosen: matching items lead and the rest recede. */
function renderCarried() {
  const lens = currentLens();
  const node = selection?.type === "node" ? nodeById.get(selection.id) : undefined;
  const show = Boolean(node) && lens !== "explorer" && lens !== "performer";
  carried.hidden = !show;
  const subject: Domain | undefined = show ? node!.domains[0] : undefined;
  for (const el of document.querySelectorAll<HTMLElement>("[data-domains]")) {
    el.classList.toggle("is-off", subject !== undefined && !el.dataset.domains!.split(" ").includes(subject));
  }
  if (!show || !node || !subject) return;
  const related = graph.nodes.filter((n) => n.id !== node.id && n.lenses.includes(lens) && n.domains.includes(subject) && n.kind !== "domain").slice(0, 5);
  carried.replaceChildren(
    h("p", {}, `Looking at ${domainInfo[subject]} through this lens`),
    h("ul", {}, ...related.map((n) => h("li", {}, h("a", { href: n.href }, n.label)))),
    h("button", { type: "button", class: "action", onClick: () => select(null) }, h("span", {}, "Show everything")),
  );
}

function render() {
  const lens = currentLens();
  panel.hidden = !selection;
  intro.hidden = Boolean(selection);
  stage.classList.toggle("has-selection", Boolean(selection) && lens === "explorer");
  panel.scrollTop = 0;
  if (selection?.type === "node") {
    renderNode(selection.id);
    discover(selection.id);
  } else if (selection) renderEdge(selection.id);
  renderCarried();
  if (lens === "explorer") {
    if (selection?.type === "node") map.showNode(selection.id);
    else if (selection) map.showEdge(selection.id);
    else map.showAll();
  } else if (lens === "performer") {
    game.enter(selection?.type === "node" ? selection.id : undefined);
  }
  refreshLens();
}

intro.querySelector<HTMLAnchorElement>("[data-edge]")!.addEventListener("click", (event) => {
  event.preventDefault();
  select({ type: "edge", id: "listening" }, true);
});
panel.addEventListener("keydown", (event) => {
  if (event.key === "Escape") select(null);
});
for (const button of stage.querySelectorAll<HTMLButtonElement>("[data-zoom]")) {
  button.addEventListener("click", () => {
    const { zoom } = button.dataset;
    if (zoom === "reset") map.recenter();
    else map.zoom(zoom === "in" ? 1.45 : 1 / 1.45);
  });
}
addEventListener("popstate", () => {
  selection = selectionFromUrl();
  render();
});
document.addEventListener("lenschange", render);

// ── Immersive view, downloaded only when asked for ───────

const opener = stage.querySelector<HTMLButtonElement>("[data-immerse]")!;
opener.addEventListener("click", async () => {
  const label = opener.querySelector("span")!;
  const fail = (text: string) => {
    label.textContent = text;
    opener.disabled = true;
  };
  const probe = document.createElement("canvas");
  if (!probe.getContext("webgl2")) return fail("3D isn’t available here");
  label.textContent = "Opening";
  try {
    const { openImmersive } = await import("./immersive.ts");
    label.textContent = "Step inside";
    await openImmersive({
      graph,
      selected: selection?.type === "node" ? selection.id : selection ? edgeById.get(selection.id)!.from : null,
      onExit: (id) => {
        if (id) select({ type: "node", id });
        opener.focus();
      },
    });
  } catch {
    document.querySelector<HTMLDialogElement>("#immersive")?.close();
    fail("3D didn’t start");
  }
});

render();
