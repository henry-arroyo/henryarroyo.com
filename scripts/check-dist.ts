/** Last look at the built site: no drafts, no private fields, no third parties, no dead internal links. */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { loadContent } from "./load-content.ts";

const dist = new URL("../dist/", import.meta.url).pathname;
const files = readdirSync(dist, { recursive: true, encoding: "utf8" }).filter((f) => statSync(join(dist, f)).isFile());
const text = files.filter((f) => /\.(html|js|css|json|xml|txt|svg)$/.test(f)).map((f) => [f, readFileSync(join(dist, f), "utf8")] as const);
const problems: string[] = [];

const held = loadContent().nodes.filter((n) => n.status !== "published");
const banned = ["DRAFT-CANARY", "provenance", "mailto:", ...held.map((n) => n.title), ...held.map((n) => `"${n.id}"`)];
/** Links may point anywhere. Anything the page itself loads may not: only namespaces and our own domain. */
const allowed = /^https?:\/\/(henryarroyo\.com|www\.w3\.org|www\.sitemaps\.org|www\.google\.com\/schemas|ogp\.me)/;

/** The editor names private fields and has its own addresses, so only /edit/ may load its code. */
const scripts = (body: string) => [...body.matchAll(/(?:src|href)="\/(_astro\/[^"]+\.js)"/g)].map((m) => m[1]!);
const editor = new Set(text.filter(([f]) => f === "edit/index.html").flatMap(([, body]) => scripts(body)));
for (const [file, body] of text) {
  if (!file.endsWith(".html") || file === "edit/index.html") continue;
  if (body.includes("/edit/")) problems.push(`${file} mentions the editor`);
  for (const script of scripts(body)) editor.delete(script);
}
if (editor.size !== 1) problems.push("The editor should be exactly one script that no public page loads");

for (const [file, body] of text) {
  if (editor.has(file)) continue;
  for (const word of banned) if (body.includes(word)) problems.push(`${file} contains "${word}"`);
  if (file.endsWith(".html") || file.endsWith(".css")) {
    for (const [url] of body.replace(/<a\s[^>]*>/g, "").replace(/data-(player|api|login)="[^"]*"/g, "").matchAll(/https?:\/\/[^\s"'<>)\\]+/g)) if (!allowed.test(url)) problems.push(`${file} refers to ${url}`);
  }
  if (!file.endsWith(".html")) continue;
  for (const [, link] of body.matchAll(/(?:href|src)="(\/[^"#?]*)/g)) {
    const target = join(dist, link!);
    if (!existsSync(link!.endsWith("/") ? join(target, "index.html") : target)) problems.push(`${file} links to missing ${link}`);
  }
}
if (problems.length > 0) {
  console.error(`Built site failed its check:\n${[...new Set(problems)].map((p) => `  • ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`Built site is clean: ${text.filter(([f]) => f.endsWith(".html")).length} pages, ${held.length} held back.`);
