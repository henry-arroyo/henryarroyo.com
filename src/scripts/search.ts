import { search, type SearchItem } from "../lib/search.ts";
import { refreshLens } from "./lens.ts";

export function startSearch() {
  const dialog = document.querySelector<HTMLDialogElement>("#search");
  const input = dialog?.querySelector<HTMLInputElement>("input");
  const list = dialog?.querySelector<HTMLUListElement>("[data-results]");
  const status = dialog?.querySelector<HTMLElement>("[data-status]");
  if (!dialog || !input || !list || !status) return;

  let items: SearchItem[] | null = null;
  let active = -1;

  const options = () => [...list.querySelectorAll<HTMLAnchorElement>("a")];
  const highlight = (index: number) => {
    active = index;
    options().forEach((option, i) => option.classList.toggle("is-active", i === index));
    options()[index]?.scrollIntoView({ block: "nearest" });
    const id = options()[index]?.id;
    if (id) input.setAttribute("aria-activedescendant", id);
    else input.removeAttribute("aria-activedescendant");
  };

  const render = () => {
    if (!items) return;
    const query = input.value.trim();
    const found = search(items, query);
    list.replaceChildren(
      ...found.map((item, i) => {
        const row = document.createElement("li");
        row.role = "presentation";
        const link = document.createElement("a");
        link.href = item.href;
        link.id = `result-${i}`;
        link.role = "option";
        link.tabIndex = -1;
        for (const [name, text] of [["title", item.title], ["kind", item.kind], ["summary", item.summary]] as const) {
          const span = document.createElement("span");
          span.className = `result-${name}`;
          span.textContent = text;
          link.append(span);
        }
        row.append(link);
        return row;
      }),
    );
    refreshLens(); // New links need a shared lens too.
    status.textContent = query
      ? found.length === 0
        ? `Nothing matches “${query}”. The index lists everything here.`
        : `${found.length} ${found.length === 1 ? "result" : "results"}`
      : "";
    highlight(found.length > 0 ? 0 : -1);
  };

  const open = async () => {
    if (dialog.open) return;
    dialog.showModal();
    input.select();
    if (items) return;
    try {
      const response = await fetch("/search.json");
      if (!response.ok) throw new Error(String(response.status));
      items = (await response.json()) as SearchItem[];
      render();
    } catch {
      status.textContent = "Search didn’t load. The index lists everything here.";
    }
  };

  for (const opener of document.querySelectorAll("[data-open-search]")) {
    opener.addEventListener("click", (event) => {
      event.preventDefault();
      void open();
    });
  }
  addEventListener("keydown", (event) => {
    const typing = event.target instanceof HTMLElement && event.target.matches("input, textarea, [contenteditable]");
    const slash = event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey;
    if (slash || (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey))) {
      event.preventDefault();
      void open();
    }
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  input.addEventListener("input", render);
  input.addEventListener("keydown", (event) => {
    const count = options().length;
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && count > 0) {
      event.preventDefault();
      highlight((active + (event.key === "ArrowDown" ? 1 : -1) + count) % count);
    } else if (event.key === "Enter") {
      event.preventDefault();
      options()[active]?.click();
    }
  });
}
