/** The same graph and the same sky, from inside. Loaded only on request. */
import {
  AdditiveBlending, BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Line, LineBasicMaterial, PerspectiveCamera,
  Points, PointsMaterial, Scene, Sprite, SpriteMaterial, Vector3, WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { edgesOf, otherEnd } from "../lib/graph.ts";
import type { PublicGraph } from "../lib/public.ts";
import { h } from "./dom.ts";
import { discover, isStill } from "./prefs.ts";
import { loadStars } from "./sky.ts";

interface Options { graph: PublicGraph; selected: string | null; onExit: (selected: string | null) => void }

function glow(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const fill = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  fill.addColorStop(0, "rgba(255,255,255,1)");
  fill.addColorStop(0.16, "rgba(255,255,255,0.95)");
  fill.addColorStop(0.26, "rgba(255,255,255,0.16)");
  fill.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = fill;
  context.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

export async function openImmersive({ graph, selected: initial, onExit }: Options) {
  const dialog = document.querySelector<HTMLDialogElement>("#immersive")!;
  const space = dialog.querySelector<HTMLElement>("[data-space]")!;
  const caption = dialog.querySelector<HTMLElement>("[data-caption]")!;
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.domElement.setAttribute("aria-hidden", "true");
  space.replaceChildren(renderer.domElement);

  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, 0.1, 400);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !isStill();
  controls.enablePan = false;
  controls.minDistance = 2.5;
  controls.maxDistance = 26;

  const home = { eye: new Vector3(-1.8, 1, 15.5), target: new Vector3(-1.8, -0.1, 0) };
  const styles = getComputedStyle(document.documentElement);
  const texture = glow();
  const trash: { dispose(): void }[] = [texture];
  const spots = new Map<string, Vector3>();
  const tags = new Map<string, HTMLButtonElement>();

  for (const node of graph.nodes) {
    const at = new Vector3((node.map.x - 500) / 68, (350 - node.map.y) / 68, node.map.z * 9);
    spots.set(node.id, at);
    const material = new SpriteMaterial({ map: texture, color: new Color(styles.getPropertyValue(`--star-${node.domains[0]}`).trim()), blending: AdditiveBlending, depthWrite: false });
    const sprite = new Sprite(material);
    sprite.position.copy(at);
    sprite.scale.setScalar((node.kind === "domain" ? 0.75 : 0.3) + Math.sqrt(node.size) * 0.09);
    scene.add(sprite);
    trash.push(material);
    const tag = h("button", { type: "button", class: `tag is-${node.kind}`, onClick: () => focus(node.id) }, node.label);
    tags.set(node.id, tag);
    space.append(tag);
  }

  const lines = new Map<string, LineBasicMaterial>();
  for (const edge of graph.edges) {
    const geometry = new BufferGeometry().setFromPoints([spots.get(edge.from)!, spots.get(edge.to)!]);
    const material = new LineBasicMaterial({ color: 0xefebe2, transparent: true, opacity: 0.14 });
    scene.add(new Line(geometry, material));
    lines.set(edge.id, material);
    trash.push(geometry, material);
  }

  // The same catalogue as the flat sky, wrapped all the way around.
  void loadStars().then((stars) => {
    for (const [from, to, size] of [[-2, 1.8, 3.4], [1.8, 3.4, 2.4], [3.4, 4.8, 1.6], [4.8, 6.2, 1.1]] as const) {
      const band = stars.filter((s) => s.mag >= from && s.mag < to);
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(band.flatMap((s) => {
        const turn = s.ra - 3.733;
        return [-Math.sin(turn) * Math.cos(s.dec) * 180, Math.sin(s.dec) * 180, -Math.cos(turn) * Math.cos(s.dec) * 180];
      }), 3));
      geometry.setAttribute("color", new Float32BufferAttribute(band.flatMap((s) => {
        const light = Math.min(1, 0.45 + (6.2 - s.mag) * 0.16);
        return s.color.split(",").map((c) => (Number(c) / 255) * light);
      }), 3));
      const material = new PointsMaterial({ size: size * Math.min(devicePixelRatio, 2), sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending });
      scene.add(new Points(geometry, material));
      trash.push(geometry, material);
    }
  }).catch(() => undefined);

  let selected: string | null = null;
  let flight: { began: number; eye: Vector3; target: Vector3; toEye: Vector3; toTarget: Vector3 } | null = null;

  function fly(toEye: Vector3, toTarget: Vector3) {
    if (isStill()) {
      camera.position.copy(toEye);
      controls.target.copy(toTarget);
    } else flight = { began: performance.now(), eye: camera.position.clone(), target: controls.target.clone(), toEye, toTarget };
  }

  function light() {
    const near = new Set(selected ? edgesOf(graph.edges, selected).map((e) => otherEnd(e, selected!)) : []);
    for (const edge of graph.edges) {
      const lit = edge.from === selected || edge.to === selected;
      const material = lines.get(edge.id)!;
      material.opacity = lit ? 0.85 : selected ? 0.05 : 0.14;
      material.color.set(lit ? 0xffe0a6 : 0xefebe2);
    }
    for (const node of graph.nodes) {
      const tag = tags.get(node.id)!;
      const major = node.kind === "domain" || node.kind === "idea";
      tag.hidden = selected ? !near.has(node.id) && node.id !== selected && node.kind !== "domain" : !major;
      tag.classList.toggle("is-near", near.has(node.id));
      tag.classList.toggle("is-selected", node.id === selected);
      tag.setAttribute("aria-pressed", String(node.id === selected));
    }
    const node = graph.nodes.find((n) => n.id === selected);
    caption.replaceChildren(h("h2", { class: "display" }, node?.title ?? "Choose a star"), h("p", {}, node?.summary ?? "The sky out here is the real one."));
  }

  function focus(id: string) {
    selected = id;
    discover(id);
    const target = spots.get(id)!.clone();
    const away = camera.position.clone().sub(controls.target).setLength(7.5);
    light();
    fly(target.clone().add(away), target);
  }

  function recenter() {
    selected = null;
    light();
    fly(home.eye.clone(), home.target.clone());
  }

  function dolly(factor: number) {
    const offset = camera.position.clone().sub(controls.target);
    offset.setLength(Math.max(controls.minDistance, Math.min(controls.maxDistance, offset.length() * factor)));
    fly(controls.target.clone().add(offset), controls.target.clone());
  }

  function turn(x: number, y: number) {
    const offset = camera.position.clone().sub(controls.target);
    const side = new Vector3().crossVectors(camera.up, offset).normalize();
    const tilted = offset.clone().applyAxisAngle(side, y);
    if (Math.abs(tilted.clone().normalize().y) < 0.95) offset.copy(tilted);
    offset.applyAxisAngle(camera.up, x);
    flight = null;
    camera.position.copy(controls.target).add(offset);
  }

  const point = new Vector3();
  function frame(now: number) {
    if (flight) {
      const t = Math.min(1, (now - flight.began) / 1100);
      const e = 1 - (1 - t) ** 4;
      camera.position.lerpVectors(flight.eye, flight.toEye, e);
      controls.target.lerpVectors(flight.target, flight.toTarget, e);
      if (t === 1) flight = null;
    }
    controls.update();
    renderer.render(scene, camera);
    const { clientWidth: w, clientHeight: t } = space;
    for (const [id, tag] of tags) {
      point.copy(spots.get(id)!).project(camera);
      const visible = point.z < 1 && Math.abs(point.x) < 1.1 && Math.abs(point.y) < 1.1;
      tag.style.visibility = visible ? "visible" : "hidden";
      if (visible) tag.style.transform = `translate(${((point.x + 1) / 2) * w}px, ${((1 - point.y) / 2) * t}px) translateY(-50%)`;
    }
  }

  function resize() {
    const { clientWidth: w, clientHeight: t } = space;
    if (!w || !t) return;
    camera.aspect = w / t;
    camera.fov = w < t ? 72 : 50;
    camera.updateProjectionMatrix();
    renderer.setSize(w, t);
  }

  const stop = new AbortController();
  const { signal } = stop;
  controls.addEventListener("start", () => { flight = null; });
  addEventListener("resize", resize, { signal });
  dialog.addEventListener("click", (event) => {
    const action = (event.target as Element).closest<HTMLElement>("[data-3d]")?.dataset["3d"];
    if (action === "in") dolly(0.75);
    if (action === "out") dolly(1.33);
    if (action === "reset") recenter();
    if (action === "exit") dialog.close();
  }, { signal });
  dialog.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[event.key];
    if (!step) return;
    event.preventDefault();
    turn(step[0]!, step[1]!);
  }, { signal });
  dialog.addEventListener("close", () => {
    stop.abort();
    renderer.setAnimationLoop(null);
    controls.dispose();
    for (const item of trash) item.dispose();
    renderer.dispose();
    space.replaceChildren();
    onExit(selected);
  }, { once: true });

  dialog.showModal();
  resize();
  camera.position.copy(home.eye);
  light();
  if (initial) focus(initial);
  renderer.setAnimationLoop(frame);
}
