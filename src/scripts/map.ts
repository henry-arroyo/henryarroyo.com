import { edgesOf, otherEnd } from "../lib/graph.ts";
import type { PublicGraph, PublicNode } from "../lib/public.ts";
import { isStill } from "./prefs.ts";

interface Camera { x: number; y: number; k: number }
interface Placed { node: PublicNode; el: HTMLAnchorElement; x: number; y: number; r: number; name: HTMLElement; width: number }
export interface MapHandlers { node(id: string): void; edge(id: string): void; escape(): void }

const WIDTH = 1000;
const HEIGHT = 700;
const HOME: Camera = { x: WIDTH / 2, y: HEIGHT / 2, k: 1 };
const REACH = { min: 0.8, max: 4 };

export class StarMap {
  private readonly frame: HTMLElement;
  private readonly chart: HTMLElement;
  private readonly label: HTMLElement;
  private readonly stars = new Map<string, Placed>();
  private readonly lines = new Map<string, { el: SVGGElement; parts: SVGLineElement[] }>();
  private readonly graph: PublicGraph;
  private readonly handlers: MapHandlers;
  private camera: Camera = { ...HOME };
  private size = { w: 1, h: 1 };
  private margin = { left: 0, right: 0 };
  private pointer = { x: 0, y: 0 };
  private labelled: string | null = "listening";
  private restingLabel: string | null = "listening";
  private flight = 0;
  private drawn = false;

  constructor(stage: HTMLElement, graph: PublicGraph, handlers: MapHandlers) {
    this.graph = graph;
    this.handlers = handlers;
    this.frame = stage.querySelector<HTMLElement>("[data-frame]")!;
    this.chart = stage.querySelector<HTMLElement>("[data-chart]")!;
    this.label = stage.querySelector<HTMLElement>("[data-edge-label]")!;
    for (const node of graph.nodes) {
      const el = stage.querySelector<HTMLAnchorElement>(`[data-star="${node.id}"]`)!;
      el.style.left = el.style.top = "0";
      this.stars.set(node.id, { node, el, x: 0, y: 0, r: Number.parseFloat(el.style.getPropertyValue("--r")), name: el.querySelector<HTMLElement>(".name")!, width: 0 });
    }
    for (const edge of graph.edges) {
      const el = stage.querySelector<SVGGElement>(`[data-edge-line="${edge.id}"]`)!;
      this.lines.set(edge.id, { el, parts: [...el.querySelectorAll("line")] });
    }
    const svg = this.frame.querySelector("svg")!;
    svg.removeAttribute("viewBox");
    this.listen();
    this.rove("music");
    new ResizeObserver(() => this.measure()).observe(this.frame);
    this.measure();
  }

  // ── Camera ───────────────────────────────────────────

  private measure() {
    const { clientWidth: w, clientHeight: h } = this.frame;
    if (w === 0 || h === 0) return;
    this.size = { w, h };
    this.margin = { left: this.frame.offsetLeft, right: this.chart.clientWidth - this.frame.offsetLeft - w };
    for (const star of this.stars.values()) star.width = star.name.offsetWidth;
    this.draw();
  }

  private place(node: PublicNode) {
    const { x, y, z } = node.map;
    const { camera, size, pointer } = this;
    const depth = 1 + z * 0.12 * (camera.k - 1);
    return {
      x: size.w / 2 + ((x - camera.x) / WIDTH) * size.w * camera.k * depth + pointer.x * z * 14,
      y: size.h / 2 + ((y - camera.y) / HEIGHT) * size.h * camera.k * depth + pointer.y * z * 14,
    };
  }

  private draw() {
    for (const star of this.stars.values()) {
      Object.assign(star, this.place(star.node));
      star.el.style.transform = `translate(${star.x.toFixed(2)}px, ${star.y.toFixed(2)}px)`;
      this.keepNameInside(star);
    }
    for (const edge of this.graph.edges) {
      const a = this.stars.get(edge.from)!;
      const b = this.stars.get(edge.to)!;
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const ux = (b.x - a.x) / length;
      const uy = (b.y - a.y) / length;
      // Lines stop short of their stars, the way a printed chart draws them.
      const from = Math.min(a.r + 7, length / 3);
      const to = Math.min(b.r + 7, length / 3);
      for (const line of this.lines.get(edge.id)!.parts) {
        line.setAttribute("x1", (a.x + ux * from).toFixed(1));
        line.setAttribute("y1", (a.y + uy * from).toFixed(1));
        line.setAttribute("x2", (b.x - ux * to).toFixed(1));
        line.setAttribute("y2", (b.y - uy * to).toFixed(1));
      }
    }
    this.drawLabel();
    this.frame.classList.toggle("is-close", this.camera.k > 1.75 && !this.frame.classList.contains("has-focus"));
    const detail = {
      x: ((HOME.x - this.camera.x) / WIDTH) * this.size.w * 0.16 + this.pointer.x * -5,
      y: ((HOME.y - this.camera.y) / HEIGHT) * this.size.h * 0.16 + this.pointer.y * -5,
      zoom: this.camera.k,
    };
    document.dispatchEvent(new CustomEvent("cameramove", { detail }));
    this.drawn = true;
  }

  /** Names prefer the side the chart gives them, and switch when the edge would cut them off. */
  private keepNameInside({ el, node, x, r, width }: Placed) {
    const gap = r + 12;
    const start = x + this.margin.left;
    const end = this.size.w + this.margin.right - x;
    const { side } = node.map;
    const fitsLeft = start > width + gap;
    const fitsRight = end > width + gap;
    const centered = side === "above" || side === "below";
    el.classList.toggle("flip-right", (side === "left" && !fitsLeft && fitsRight) || (centered && start < width / 2 && fitsRight));
    el.classList.toggle("flip-left", (side === "right" && !fitsRight && fitsLeft) || (centered && end < width / 2 && fitsLeft));
  }

  private drawLabel() {
    const edge = this.graph.edges.find((e) => e.id === this.labelled);
    this.label.classList.toggle("is-on", Boolean(edge));
    if (!edge) return;
    let a = this.stars.get(edge.from)!;
    let b = this.stars.get(edge.to)!;
    if (a.x > b.x) [a, b] = [b, a];
    this.label.textContent = edge.label;
    // A short line has no room for a name; the panel already says it.
    if (Math.hypot(b.x - a.x, b.y - a.y) < this.label.offsetWidth + 110) this.label.classList.remove("is-on");
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    this.label.style.transform =
      `translate(${((a.x + b.x) / 2).toFixed(1)}px, ${((a.y + b.y) / 2).toFixed(1)}px) rotate(${angle.toFixed(3)}rad) translate(-50%, -115%)`;
  }

  private fly(to: Camera) {
    cancelAnimationFrame(this.flight);
    const from = { ...this.camera };
    if (isStill() || !this.drawn) {
      this.camera = to;
      this.draw();
      return;
    }
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / 720);
      const e = 1 - (1 - t) ** 4;
      this.camera = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, k: from.k + (to.k - from.k) * e };
      this.draw();
      if (t < 1) this.flight = requestAnimationFrame(step);
    };
    this.flight = requestAnimationFrame(step);
  }

  private fit(ids: readonly string[], most: number) {
    const spots = ids.map((id) => this.stars.get(id)!.node.map);
    const xs = spots.map((s) => s.x);
    const ys = spots.map((s) => s.y);
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = Math.min(most, WIDTH / Math.max(right - left, 1), HEIGHT / Math.max(bottom - top, 1));
    this.fly({ x: (left + right) / 2, y: (top + bottom) / 2, k: Math.max(1, k * 0.94) });
  }

  zoom(factor: number, at = { x: this.size.w / 2, y: this.size.h / 2 }, smooth = true) {
    const { camera, size } = this;
    const k = Math.max(REACH.min, Math.min(REACH.max, camera.k * factor));
    const dx = ((at.x - size.w / 2) / size.w) * WIDTH;
    const dy = ((at.y - size.h / 2) / size.h) * HEIGHT;
    const to = { x: camera.x + dx / camera.k - dx / k, y: camera.y + dy / camera.k - dy / k, k };
    if (smooth) return this.fly(to);
    this.camera = to;
    this.draw();
  }

  recenter() {
    this.fly({ ...HOME });
  }

  // ── What is lit ──────────────────────────────────────

  private clear() {
    this.frame.classList.remove("has-focus");
    for (const { el } of this.stars.values()) {
      el.classList.remove("is-selected", "is-near", "is-walked", "is-here", "is-target");
      el.removeAttribute("aria-current");
    }
    for (const { el } of this.lines.values()) el.classList.remove("is-lit", "is-chosen", "is-walked");
  }

  private rest(label: string | null) {
    this.restingLabel = this.labelled = label;
  }

  showAll(invite = true) {
    this.clear();
    this.rest(invite ? "listening" : null);
    this.recenter();
  }

  showNode(id: string) {
    this.clear();
    this.rest(null);
    this.frame.classList.add("has-focus");
    const near = edgesOf(this.graph.edges, id);
    for (const edge of near) {
      this.lines.get(edge.id)!.el.classList.add("is-lit");
      this.stars.get(otherEnd(edge, id))!.el.classList.add("is-near");
    }
    const { el } = this.stars.get(id)!;
    el.classList.add("is-selected");
    el.setAttribute("aria-current", "true");
    this.rove(id);
    this.fit([id, ...near.map((e) => otherEnd(e, id))], 2.4);
  }

  showEdge(id: string) {
    const edge = this.graph.edges.find((e) => e.id === id)!;
    this.clear();
    this.rest(id);
    this.frame.classList.add("has-focus");
    this.lines.get(id)!.el.classList.add("is-chosen");
    for (const end of [edge.from, edge.to]) this.stars.get(end)!.el.classList.add("is-selected");
    this.fit([edge.from, edge.to], 1.7);
  }

  showRun(path: readonly string[], walked: readonly string[], next: readonly string[], target: string) {
    this.clear();
    this.rest(null);
    this.frame.classList.add("has-focus");
    const at = path[path.length - 1]!;
    for (const id of path) this.stars.get(id)!.el.classList.add("is-walked");
    for (const id of walked) this.lines.get(id)!.el.classList.add("is-walked");
    for (const edge of edgesOf(this.graph.edges, at)) {
      const other = otherEnd(edge, at);
      if (!next.includes(other)) continue;
      this.lines.get(edge.id)!.el.classList.add("is-lit");
      this.stars.get(other)!.el.classList.add("is-near");
    }
    const here = this.stars.get(at)!.el;
    here.classList.add("is-here");
    here.setAttribute("aria-current", "true");
    this.stars.get(target)!.el.classList.add("is-target");
    this.rove(at);
    this.recenter();
  }

  /** Light up one connection briefly, from a list row or the pointer. */
  hint(id: string | null) {
    for (const [key, { el }] of this.lines) {
      if (this.restingLabel !== key) el.classList.toggle("is-chosen", key === id);
    }
    this.labelled = id ?? this.restingLabel;
    this.drawLabel();
  }

  // ── Input ────────────────────────────────────────────

  /** One star is in the tab order at a time; arrows move between them. */
  private rove(id: string) {
    for (const [key, { el }] of this.stars) el.tabIndex = key === id ? 0 : -1;
  }

  private neighborToward(from: Placed, key: string): Placed | undefined {
    const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key] ?? [0, 0];
    let best: Placed | undefined;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const star of this.stars.values()) {
      const vx = star.x - from.x;
      const vy = star.y - from.y;
      const along = vx * dx! + vy * dy!;
      if (along <= 1) continue;
      const score = along + Math.abs(vx * dy! - vy * dx!) * 2.2;
      if (score < bestScore) [best, bestScore] = [star, score];
    }
    return best;
  }

  private listen() {
    const { chart, frame } = this;
    chart.classList.add("is-draggable");

    frame.addEventListener("click", (event) => {
      const target = event.target as Element;
      const star = target.closest<HTMLElement>("[data-star]");
      if (star && !(event.metaKey || event.ctrlKey || event.shiftKey)) {
        event.preventDefault();
        this.handlers.node(star.dataset.star!);
        return;
      }
      const line = target.closest<HTMLElement | SVGElement>("[data-edge-line]");
      if (line) this.handlers.edge(line.dataset.edgeLine!);
    });

    frame.addEventListener("pointerover", (event) => {
      if (event.pointerType === "touch") return;
      const line = (event.target as Element).closest<SVGElement>("[data-edge-line]");
      if (line) this.hint(line.dataset.edgeLine!);
    });
    frame.addEventListener("pointerout", (event) => {
      if ((event.target as Element).closest("[data-edge-line]")) this.hint(null);
    });

    frame.addEventListener("keydown", (event) => {
      const id = (event.target as HTMLElement).dataset.star;
      if (!id) return;
      if (event.key.startsWith("Arrow")) {
        event.preventDefault();
        const next = this.neighborToward(this.stars.get(id)!, event.key);
        if (!next) return;
        this.rove(next.node.id);
        next.el.focus({ preventScroll: true });
        this.keepInView(next);
      } else if (event.key === "Escape") {
        this.handlers.escape();
      }
    });

    // One pointer drags the map, two fingers pinch it. An upward or downward swipe
    // still scrolls the page: CSS touch-action gives those to the browser, which cancels the pointer.
    const held = new Map<number, { x: number; y: number }>();
    let grip: { x: number; y: number; spread: number; camera: Camera } | null = null;
    let moving = false;
    let swallow = false;
    const grasp = () => {
      const box = frame.getBoundingClientRect();
      const [a, b = a] = [...held.values()];
      if (!a || !b) return null;
      return { x: (a.x + b.x) / 2 - box.left, y: (a.y + b.y) / 2 - box.top, spread: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
    };
    const regrip = () => {
      const at = grasp();
      grip = at && { ...at, camera: { ...this.camera } };
    };
    chart.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || held.size === 2) return;
      if (held.size === 0) swallow = false;
      held.set(event.pointerId, { x: event.clientX, y: event.clientY });
      regrip();
    });
    chart.addEventListener("dragstart", (event) => event.preventDefault());
    addEventListener("pointermove", (event) => {
      if (!held.has(event.pointerId)) return;
      held.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const at = grasp();
      if (!at || !grip) return;
      if (!moving) {
        const [dx, dy] = [Math.abs(at.x - grip.x), Math.abs(at.y - grip.y)];
        if (held.size === 1 && event.pointerType === "touch" && (dx < 8 || dx < dy)) return;
        if (held.size === 1 && Math.hypot(dx, dy) < 5) return;
        moving = swallow = true;
        cancelAnimationFrame(this.flight);
        chart.classList.add("is-dragging");
        // Start from here, so the stars don't jump by the distance it took to be sure.
        regrip();
        return;
      }
      const { camera } = grip;
      const { w, h } = this.size;
      const bound = (n: number, max: number) => Math.max(-0.1 * max, Math.min(1.1 * max, n));
      const k = Math.max(REACH.min, Math.min(REACH.max, camera.k * (at.spread / grip.spread)));
      // Whatever was under the fingers stays under them.
      this.camera = {
        k,
        x: bound(camera.x + ((grip.x - w / 2) / camera.k - (at.x - w / 2) / k) * (WIDTH / w), WIDTH),
        y: bound(camera.y + ((grip.y - h / 2) / camera.k - (at.y - h / 2) / k) * (HEIGHT / h), HEIGHT),
      };
      this.draw();
    });
    const drop = (event: PointerEvent) => {
      if (!held.delete(event.pointerId)) return;
      regrip();
      if (held.size > 0) return;
      moving = false;
      chart.classList.remove("is-dragging");
    };
    addEventListener("pointerup", drop);
    addEventListener("pointercancel", drop);
    // A drag can end in a click. Ignore it, but never a keyboard click, which has no detail.
    chart.addEventListener("click", (event) => {
      if (!swallow || event.detail === 0) return;
      swallow = false;
      event.stopPropagation();
      event.preventDefault();
    }, { capture: true });
    // Two fingers on the map belong to the map, whichever way they move.
    chart.addEventListener("touchmove", (event) => {
      if (event.touches.length > 1 && event.cancelable) event.preventDefault();
    }, { passive: false });

    // Plain scrolling belongs to the page. Pinch and Ctrl+scroll zoom the map.
    chart.addEventListener("wheel", (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      cancelAnimationFrame(this.flight);
      const box = frame.getBoundingClientRect();
      this.zoom(Math.exp(-event.deltaY * 0.006), { x: event.clientX - box.left, y: event.clientY - box.top }, false);
    }, { passive: false });

    let aim = { x: 0, y: 0 };
    let easing = false;
    const ease = () => {
      this.pointer.x += (aim.x - this.pointer.x) * 0.06;
      this.pointer.y += (aim.y - this.pointer.y) * 0.06;
      this.draw();
      easing = Math.hypot(aim.x - this.pointer.x, aim.y - this.pointer.y) > 0.004;
      if (easing) requestAnimationFrame(ease);
    };
    chart.addEventListener("pointermove", (event) => {
      if (isStill()) return;
      aim = { x: (event.clientX / innerWidth - 0.5) * -2, y: (event.clientY / innerHeight - 0.5) * -2 };
      if (!easing) {
        easing = true;
        requestAnimationFrame(ease);
      }
    });
  }

  private keepInView(star: Placed) {
    const { w, h } = this.size;
    if (star.x >= 0 && star.x <= w && star.y >= 0 && star.y <= h) return;
    this.fly({ ...this.camera, x: star.node.map.x, y: star.node.map.y });
  }
}
