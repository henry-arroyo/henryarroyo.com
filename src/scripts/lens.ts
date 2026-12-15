import type { Lens } from "../lib/schema.ts";
import { lensInfo } from "../lib/lenses.ts";
import { applyMotion, dropCache, isLens, isStill, savedLens, saveLens, urlLens } from "./prefs.ts";

const root = document.documentElement;

export const currentLens = (): Lens => {
  const value = root.dataset.lens;
  return isLens(value) ? value : "explorer";
};

/** Keep the paragraph being read where it is while type and layout change around it. */
function holdReadingPosition(change: () => void) {
  const article = document.querySelector("[data-reading]");
  const line = 120;
  const anchor = article && scrollY > 0
    ? [...article.querySelectorAll<HTMLElement>("h1, h2, p, li, figure")].find((el) => el.getBoundingClientRect().bottom > line)
    : undefined;
  const before = anchor?.getBoundingClientRect().top ?? 0;
  change();
  // Each lens has its own front page, so start it from the top.
  if (document.querySelector("[data-stage]")) scrollTo({ top: 0, behavior: "instant" });
  if (anchor) scrollBy({ top: anchor.getBoundingClientRect().top - before, behavior: "instant" });
}

/** Shared links are temporary, so the URL has to come along while browsing. */
function carryLens(lens: Lens | null) {
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href^="/"]:not([data-fixed-lens])')) {
    const url = new URL(link.href);
    if (lens) url.searchParams.set("lens", lens);
    else url.searchParams.delete("lens");
    link.href = url.pathname + url.search + url.hash;
  }
}

function show(lens: Lens) {
  const changed = currentLens() !== lens;
  root.dataset.lens = lens;
  for (const button of document.querySelectorAll<HTMLElement>("[data-set-lens]")) {
    button.setAttribute("aria-pressed", String(button.dataset.setLens === lens));
  }
  const temporary = urlLens() !== null && urlLens() !== savedLens();
  root.toggleAttribute("data-shared", temporary);
  for (const slot of document.querySelectorAll("[data-lens-name]")) slot.textContent = lensInfo[lens].name;
  carryLens(temporary ? urlLens() : null);
  if (changed) document.dispatchEvent(new CustomEvent("lenschange", { detail: lens }));
}

const resolve = () => urlLens() ?? savedLens() ?? "explorer";

function withoutLensParam(): URL {
  const url = new URL(location.href);
  url.searchParams.delete("lens");
  return url;
}

/** An explicit choice: remember it and clear any temporary override. */
export function setLens(lens: Lens) {
  const kept = saveLens(lens);
  const url = withoutLensParam();
  if (!kept) url.searchParams.set("lens", lens);
  history.replaceState(history.state, "", url);
  const apply = () => holdReadingPosition(() => show(lens));
  if (document.startViewTransition && !isStill() && lens !== currentLens()) {
    // Resizing or leaving mid-fade cancels it. The change itself has already happened.
    document.startViewTransition(apply).ready.catch(() => undefined);
  } else apply();
}

export function refreshLens() {
  show(resolve());
}

export function startLens() {
  refreshLens();
  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const choice = target?.closest<HTMLElement>("[data-set-lens]")?.dataset.setLens;
    if (isLens(choice)) setLens(choice);
    if (target?.closest("[data-keep-lens]")) setLens(currentLens());
    if (target?.closest("[data-leave-lens]")) {
      history.replaceState(history.state, "", withoutLensParam());
      refreshLens();
    }
  });
  addEventListener("popstate", refreshLens);
  addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    dropCache();
    applyMotion();
    refreshLens();
  });
}
