import { choices, here, isStuck, isWon, move, movesLeft, restoreRun, startRun, undo, type Run } from "../lib/game.ts";
import { otherEnd } from "../lib/graph.ts";
import { relationInfo } from "../lib/lenses.ts";
import type { PublicGraph } from "../lib/public.ts";
import type { Challenge, Edge } from "../lib/schema.ts";
import { fill, h } from "./dom.ts";
import { refreshLens, setLens } from "./lens.ts";
import type { StarMap } from "./map.ts";
import { discover, readProgress, updateProgress } from "./prefs.ts";

const WORDS = ["zero", "one", "two", "three", "four", "five", "six"];
const count = (n: number, noun: string) => `${WORDS[n] ?? n} ${noun}${n === 1 ? "" : "s"}`;

export function startGame(panel: HTMLElement, graph: PublicGraph, map: StarMap) {
  const name = (id: string) => graph.nodes.find((n) => n.id === id)!.label;
  const between = (a: string, b: string): Edge =>
    graph.edges.find((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a))!;

  const saved = readProgress().run;
  const restored = restoreRun(saved, graph.challenges, graph.edges);
  let notice = saved && !restored ? "The map has changed since your last visit, so this path starts fresh." : "";
  let run: Run | null = restored ?? (graph.challenges[0] ? startRun(graph.challenges[0]) : null);

  function play(next: Run, focus = true) {
    run = next;
    notice = "";
    const solved = new Set(readProgress().solved);
    if (isWon(run)) solved.add(run.challenge.id);
    updateProgress({ run: { challengeId: run.challenge.id, path: run.path }, solved: [...solved] });
    discover(here(run));
    render();
    if (focus) panel.querySelector<HTMLElement>("[data-focus]")?.focus({ preventScroll: true });
  }

  function choose(id: string) {
    if (!run || id === here(run) || isWon(run)) return;
    const next = move(run, id, graph.edges);
    if (next !== run) return play(next);
    notice = isStuck(run) ? "No moves left. Undo a step or start over." : `${name(here(run))} doesn’t connect to ${name(id)} directly.`;
    render();
  }

  const button = (text: string, onClick: () => void, extra: Record<string, unknown> = {}) =>
    h("button", { type: "button", class: "button", onClick, ...extra }, text);

  function trail(current: Run) {
    return h("ol", { class: "trail", "aria-label": "Your path" }, ...current.path.map((id) => h("li", {}, name(id))));
  }

  function otherChallenges(current: Run) {
    const { solved } = readProgress();
    const rest = graph.challenges.filter((c) => c.id !== current.challenge.id);
    return h("section", { class: "others" }, h("h3", {}, "Other crossings"), h("ul", {}, ...rest.map((c: Challenge) =>
      h("li", {}, h("button", { type: "button", class: "link-row", onClick: () => play(startRun(c)) },
        h("span", { class: "to" }, `${name(c.from)} to ${name(c.to)}`),
        h("span", { class: "via" }, solved.includes(c.id) ? "Solved" : count(c.moves, "move")))))));
  }

  function tools(current: Run) {
    return h("div", { class: "game-tools" },
      !isWon(current) && button("Undo", () => play(undo(current)), { disabled: current.path.length === 1 }),
      button(isWon(current) ? "Play again" : "Start over", () => play(startRun(current.challenge)), { disabled: current.path.length === 1 }),
      button("Leave the game", () => setLens("explorer")));
  }

  function renderWon(current: Run) {
    const steps = current.path.slice(1).map((to, i) => ({ from: current.path[i]!, to, edge: between(current.path[i]!, to) }));
    const used = steps.length;
    const readings = [...new Set([current.challenge.to, ...steps.map((s) => s.edge.reading).filter((r) => r !== undefined)])]
      .map((id) => graph.nodes.find((n) => n.id === id)!).slice(0, 4);
    fill(panel, 
      h("p", { class: "meta" }, "Six Degrees"),
      h("h1", { class: "display", tabindex: "-1", "data-focus": true }, "You made it to ", h("i", {}, name(current.challenge.to))),
      h("p", { role: "status" }, `${name(current.challenge.from)} to ${name(current.challenge.to)} in ${count(used, "move")}${used < current.challenge.moves ? ", with room to spare" : ""}. There are other ways across.`),
      tools(current),
      h("ol", { class: "route" }, ...steps.map(({ from, to, edge }) =>
        h("li", {}, `${name(from)} to ${name(to)}: `, h("b", {}, edge.label), h("p", {}, edge.explanation)))),
      h("h3", {}, "Read further"),
      h("ul", {}, ...readings.map((n) => h("li", {}, h("a", { class: "link-row", href: n.href, style: "text-decoration:none" }, h("span", { class: "to" }, n.title), h("span", { class: "via" }, "Read"))))),
      otherChallenges(current),
    );
  }

  function renderPlaying(current: Run) {
    const { challenge, path } = current;
    const left = movesLeft(current);
    const at = here(current);
    const options = choices(current, graph.edges);
    const last = path.length > 1 ? between(path[path.length - 2]!, at) : null;
    fill(panel, 
      h("p", { class: "meta" }, "Six Degrees"),
      h("h1", { class: "display" }, `${name(challenge.from)} to `, h("i", {}, name(challenge.to))),
      h("div", { class: "score" },
        h("span", { class: "pips", "aria-hidden": "true" }, ...Array.from({ length: challenge.moves }, (_, i) => h("i", { class: i < left ? "is-left" : "" }))),
        h("span", { role: "status" }, path.length === 1 ? `Get there in ${count(challenge.moves, "move")} or fewer` : `${count(left, "move").replace(/^./, (c) => c.toUpperCase())} left`)),
      trail(current),
      notice ? h("p", { class: "notice", role: "alert", style: "margin-top:1rem" }, notice) : null,
      last && h("div", { class: "crossed" }, h("b", {}, last.label), h("span", { class: "meta" }, `  ${relationInfo[last.relation].name}`), h("p", {}, last.explanation)),
      isStuck(current)
        ? h("div", {}, h("h3", { tabindex: "-1", "data-focus": true }, `Out of moves at ${name(at)}`), h("p", {}, "Undo a step and try another way, or start over."))
        : h("div", {}, h("h3", { tabindex: "-1", "data-focus": true }, `From ${name(at)} you can go to`),
            h("ul", { class: "choices" }, ...options.map((edge) => {
              const to = otherEnd(edge, at);
              const row = h("button", { type: "button", class: "link-row", "data-move": to, onClick: () => play(move(current, to, graph.edges)) },
                h("span", { class: "to" }, name(to)), h("span", { class: "via" }, edge.label));
              row.addEventListener("pointerenter", () => map.hint(edge.id));
              row.addEventListener("pointerleave", () => map.hint(null));
              row.addEventListener("focus", () => map.hint(edge.id));
              row.addEventListener("blur", () => map.hint(null));
              return h("li", {}, row);
            }))),
      tools(current),
      path.length === 1 && otherChallenges(current),
    );
  }

  function render() {
    if (!run) {
      fill(panel, h("h1", { class: "display" }, "Six Degrees"), h("p", {}, "There are no crossings to play right now."));
      return;
    }
    if (isWon(run)) renderWon(run);
    else renderPlaying(run);
    panel.scrollTop = 0;
    const walked = run.path.slice(1).map((to, i) => between(run!.path[i]!, to).id);
    map.showRun(run.path, walked, choices(run, graph.edges).map((e) => otherEnd(e, here(run!))), run.challenge.to);
    refreshLens();
  }

  return {
    choose,
    chooseEdge(id: string) {
      const edge = graph.edges.find((e) => e.id === id);
      if (run && edge && (edge.from === here(run) || edge.to === here(run))) choose(otherEnd(edge, here(run)));
    },
    /** Arriving from a selected star? Prefer a crossing that involves it, unless one is under way. */
    enter(subject?: string) {
      if (subject && run && run.path.length === 1) {
        const match = graph.challenges.find((c) => c.from === subject || c.to === subject);
        if (match) run = startRun(match);
      }
      render();
    },
  };
}
