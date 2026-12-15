type Child = Node | string | null | undefined | false;
interface Props { class?: string; onClick?: (event: MouseEvent) => void; [attribute: string]: unknown }

/** Small element builder. Text is always text, never markup. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === false || value === null) continue;
    if (name === "onClick") el.addEventListener("click", value as EventListener);
    else el.setAttribute(name, value === true ? "" : String(value));
  }
  el.append(...children.filter((c): c is Node | string => Boolean(c)));
  return el;
}

/** Replace an element's contents, skipping empty values instead of printing them. */
export const fill = (el: Element, ...children: Child[]) =>
  el.replaceChildren(...children.filter((c): c is Node | string => Boolean(c)));
