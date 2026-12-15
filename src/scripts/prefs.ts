import { LENSES, type Lens } from "../lib/vocabulary.ts";

export type Motion = "system" | "full" | "reduced";
export interface Progress {
  motion: Motion;
  sound: boolean;
  discovered: string[];
  solved: string[];
  run: unknown;
}

const COOKIE = "lens";
const KEY = "ha:v1";
const YEAR = 60 * 60 * 24 * 365;
const blank = (): Progress => ({ motion: "system", sound: false, discovered: [], solved: [], run: null });

export const isLens = (value: unknown): value is Lens => LENSES.includes(value as Lens);

export const urlLens = (): Lens | null => {
  const value = new URLSearchParams(location.search).get("lens");
  return isLens(value) ? value : null;
};

export function savedLens(): Lens | null {
  try {
    const value = /(?:^|; )lens=([^;]*)/.exec(document.cookie)?.[1];
    return isLens(value) ? value : null;
  } catch {
    return null;
  }
}

const cookie = (value: string, age: number) => {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  try {
    document.cookie = `${COOKIE}=${value}; Path=/; Max-Age=${age}; SameSite=Lax${secure}`;
  } catch {
    /* Cookies are blocked. The URL carries the choice instead; see setLens. */
  }
};

/** True when the browser kept it. */
export function saveLens(lens: Lens): boolean {
  cookie(lens, YEAR);
  return savedLens() === lens;
}
export const forgetLens = () => cookie("", 0);

/** Session copy, so the site still works when storage is blocked. */
let memory: Progress | null = null;

const strings = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []);

export function readProgress(): Progress {
  if (memory) return memory;
  const base = blank();
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (typeof raw === "object" && raw !== null) {
      const saved = raw as Partial<Record<keyof Progress, unknown>>;
      if (saved.motion === "full" || saved.motion === "reduced") base.motion = saved.motion;
      base.sound = saved.sound === true;
      base.discovered = strings(saved.discovered);
      base.solved = strings(saved.solved);
      base.run = saved.run ?? null;
    }
  } catch {
    /* Blocked or corrupted. Start clean. */
  }
  memory = base;
  return base;
}

export function updateProgress(change: Partial<Progress>): boolean {
  memory = { ...readProgress(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
    return true;
  } catch {
    return false;
  }
}

export const resetProgress = () => updateProgress({ discovered: [], solved: [], run: null });

export function forgetEverything() {
  forgetLens();
  memory = blank();
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* Nothing was stored. */
  }
}

/** Another tab, or a page restored from the back/forward cache, may have moved on. */
export const dropCache = () => {
  memory = null;
};

export function discover(id: string) {
  const { discovered } = readProgress();
  if (!discovered.includes(id)) updateProgress({ discovered: [...discovered, id] });
}

export function applyMotion() {
  const { motion } = readProgress();
  const reduced = motion === "reduced" || (motion === "system" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  document.documentElement.dataset.motion = reduced ? "reduced" : "full";
}
export const isStill = () => document.documentElement.dataset.motion === "reduced";
