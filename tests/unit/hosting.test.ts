import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const code = readFileSync(new URL("../../hosting/rewrite.js", import.meta.url), "utf8");
type Reply = { uri?: string; statusCode?: number; headers?: { location: { value: string } } };
const ask = (uri: string, querystring: Record<string, { value: string }> = {}) =>
  runInNewContext(`${code}; handler(event)`, { event: { request: { uri, querystring } } }) as Reply;

test("directory addresses reach their index file, and files are left alone", () => {
  assert.equal(ask("/").uri, "/index.html");
  assert.equal(ask("/stories/little-cities/").uri, "/stories/little-cities/index.html");
  for (const file of ["/sky.bin", "/search.json", "/_astro/site.B1_x-2.js", "/404.html"]) assert.equal(ask(file).uri, file);
});

test("a missing slash redirects on this site only, and keeps the lens", () => {
  const reply = ask("/about", { lens: { value: "thinker" } });
  assert.equal(reply.statusCode, 301);
  assert.equal(reply.headers!.location.value, "/about/?lens=thinker");
  assert.equal(ask("//evil.test").uri, "//evil.test");
  assert.equal(ask("//evil").headers!.location.value, "/evil/");
});

test("the template deploys exactly this function", () => {
  const template = readFileSync(new URL("../../hosting/stack.yaml", import.meta.url), "utf8");
  const indented = code.trimEnd().split("\n").map((l) => (l ? `        ${l}` : "")).join("\n");
  assert.ok(template.includes(`FunctionCode: |\n${indented}\n`), "copy hosting/rewrite.js into hosting/stack.yaml");
});
