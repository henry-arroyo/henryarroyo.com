/**
 * The background is the real sky: every star to magnitude 6 around Arcturus,
 * which passes nearly overhead on Maui. Positions never change between visits.
 */
import { currentLens } from "./lens.ts";
import { isStill } from "./prefs.ts";

export interface Star { ra: number; dec: number; mag: number; color: string }

const CENTER = { ra: (213.9 * Math.PI) / 180, dec: (19.2 * Math.PI) / 180 };
/** Faintest magnitude drawn per lens. The interface gets quieter as this drops. */
const LIMIT = { explorer: 6, performer: 5.2, thinker: 4.6, musician: 5, professional: 5.4, engineer: 4.6 };

let catalogue: Promise<Star[]> | undefined;

function tint(bv: number): string {
  if (bv < 0) return "170,196,255";
  if (bv < 0.3) return "206,221,255";
  if (bv < 0.6) return "244,243,255";
  if (bv < 0.9) return "255,240,218";
  if (bv < 1.3) return "255,214,170";
  return "255,186,140";
}

export function loadStars(): Promise<Star[]> {
  catalogue ??= fetch("/sky.bin")
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((buffer) => {
      const view = new DataView(buffer);
      return Array.from({ length: Math.floor(buffer.byteLength / 6) }, (_, i) => ({
        ra: (view.getUint16(i * 6, true) / 65535) * Math.PI * 2,
        dec: ((view.getInt16(i * 6 + 2, true) / 32767) * Math.PI) / 2,
        mag: view.getUint8(i * 6 + 4) / 25 - 2,
        color: tint(view.getUint8(i * 6 + 5) / 80 - 0.5),
      }));
    });
  return catalogue;
}

interface Dot { x: number; y: number; r: number; alpha: number; depth: number; mag: number; color: string }

export async function startSky(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) return;
  let stars: Star[];
  try {
    stars = await loadStars();
  } catch {
    return; // A dark sky is a fine fallback.
  }

  const dots: Dot[] = [];
  for (const star of stars) {
    const delta = star.ra - CENTER.ra;
    const cosc = Math.sin(CENTER.dec) * Math.sin(star.dec) + Math.cos(CENTER.dec) * Math.cos(star.dec) * Math.cos(delta);
    if (cosc < 0.1) continue;
    // Stereographic projection, seen from the ground, so east is to the left.
    const k = 2 / (1 + cosc);
    const bright = Math.max(0, 6.2 - star.mag);
    dots.push({
      x: -k * Math.cos(star.dec) * Math.sin(delta),
      y: -k * (Math.cos(CENTER.dec) * Math.sin(star.dec) - Math.sin(CENTER.dec) * Math.cos(star.dec) * Math.cos(delta)),
      r: 0.36 + bright ** 1.35 * 0.135,
      alpha: Math.min(0.92, 0.2 + bright * 0.13),
      depth: 0.25 + Math.min(1, bright / 6) * 0.75,
      mag: star.mag,
      color: star.color,
    });
  }

  let offset = { x: 0, y: 0, zoom: 1 };
  let queued = false;

  const draw = () => {
    queued = false;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const { innerWidth: w, innerHeight: h } = window;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, w, h);
    const limit = LIMIT[currentLens()];
    const scale = Math.max(w, h * 1.3) * 0.46;
    for (const dot of dots) {
      if (dot.mag > limit) break; // Sorted brightest first.
      const zoom = 1 + (offset.zoom - 1) * 0.12 * dot.depth;
      const x = w * 0.56 + dot.x * scale * zoom + offset.x * dot.depth;
      const y = h * 0.5 + dot.y * scale * zoom + offset.y * dot.depth;
      if (x < -4 || y < -4 || x > w + 4 || y > h + 4) continue;
      context.fillStyle = `rgba(${dot.color},${dot.alpha})`;
      context.beginPath();
      context.arc(x, y, dot.r, 0, Math.PI * 2);
      context.fill();
    }
  };
  const queue = () => {
    if (!queued) requestAnimationFrame(draw);
    queued = true;
  };

  draw();
  canvas.classList.add("is-lit");
  addEventListener("resize", queue);
  document.addEventListener("lenschange", queue);
  // The map reports its camera here, and the stars follow at a distance.
  document.addEventListener("cameramove", (event) => {
    offset = isStill() ? { x: 0, y: 0, zoom: 1 } : (event as CustomEvent<typeof offset>).detail;
    queue();
  });
}
