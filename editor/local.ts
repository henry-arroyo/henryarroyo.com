/** Content as ordinary files in a folder: src/content on this computer. */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Refused, versionOf, type Files, type Storage } from "./store.ts";

export const CONTENT = new URL("../src/content/", import.meta.url).pathname;

export function readFolder(root: string): Files {
  const names = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => /\.(md|json)$/.test(f)).sort();
  return Object.fromEntries(names.map((f) => [f, readFileSync(join(root, f), "utf8")]));
}

/** Writes only what differs, so the dev server reloads no more than it has to. */
export function writeFolder(root: string, files: Files) {
  const before = readFolder(root);
  for (const [name, text] of Object.entries(files)) {
    if (before[name] === text) continue;
    if (!/^(nodes\/)?[a-z0-9-]+\.(md|json)$/.test(name)) throw new Error(`Unexpected content file name: ${name}`);
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
  }
}

export function folder(root: string): Storage {
  return {
    async read() {
      const files = readFolder(root);
      return { files, tag: versionOf(files) };
    },
    async write(files, tag) {
      if (versionOf(readFolder(root)) !== tag) throw new Refused("The files changed while saving. Try again.");
      writeFolder(root, files);
    },
  };
}
