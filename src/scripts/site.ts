import { applyMotion, discover } from "./prefs.ts";
import { startLens } from "./lens.ts";
import { startSky } from "./sky.ts";
import { startSearch } from "./search.ts";

applyMotion();
matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", applyMotion);
startLens();
startSearch();

const sky = document.querySelector<HTMLCanvasElement>("#sky");
if (sky) void startSky(sky);

const here = document.querySelector<HTMLElement>("[data-node-page]")?.dataset.nodePage;
if (here) discover(here);

const menu = document.querySelector<HTMLDetailsElement>("[data-lens-menu]");
if (menu) {
  const summary = menu.querySelector("summary");
  document.addEventListener("click", (event) => {
    if (menu.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
  });
  menu.addEventListener("keydown", (event) => {
    const options = [...menu.querySelectorAll<HTMLButtonElement>("[data-set-lens]")];
    const at = options.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "Escape" && menu.open) {
      event.stopPropagation();
      menu.open = false;
      summary?.focus();
    } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && menu.open) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      options[(at + step + options.length) % options.length]?.focus();
    }
  });
  menu.addEventListener("focusout", (event) => {
    if (event.relatedTarget instanceof Node && !menu.contains(event.relatedTarget)) menu.open = false;
  });
  menu.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("[data-set-lens]")) {
      menu.open = false;
      summary?.focus({ preventScroll: true });
    }
  });
}
