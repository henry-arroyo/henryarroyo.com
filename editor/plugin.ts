/** The editor on the dev server. It edits the files in src/content. The live editor is src/pages/edit.astro with lambda.ts behind it. */
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AstroIntegration } from "astro";
import { answer } from "./api.ts";
import { CONTENT, folder } from "./local.ts";
import { openStore } from "./store.ts";

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

async function bodyOf(req: IncomingMessage): Promise<string> {
  const parts: Buffer[] = [];
  for await (const part of req) parts.push(part as Buffer);
  return Buffer.concat(parts).toString("utf8");
}

export function contentEditor(): AstroIntegration {
  return {
    name: "content-editor",
    hooks: {
      "astro:server:setup": ({ server, logger }) => {
        const store = openStore(folder(CONTENT));
        const publisher = { state: async () => "local" as const, start: async () => {} };
        const page = new URL("./index.html", import.meta.url);
        const send = (res: ServerResponse, status: number, value: unknown) => {
          res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
          res.end(JSON.stringify(value));
        };
        server.middlewares.use((req, res, next) => {
          const path = (req.url ?? "").split("?")[0]!;
          if (!path.startsWith("/edit/")) return next();
          // This can write files, so only this machine may use it, and only from its own page.
          const host = req.headers.host ?? "";
          if (!LOCAL.test(host)) return send(res, 403, { error: "The editor only works on localhost." });
          if (path === "/edit/") {
            res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
            return res.end(readFileSync(page));
          }
          void (async () => {
            if (req.method !== "GET" && (req.headers.origin !== `http://${host}` || !req.headers["content-type"]?.startsWith("application/json"))) {
              return send(res, 403, { error: "Saving only works from the editor page." });
            }
            const action = /^\/edit\/api\/(?:([a-z]+)\/)?$/.exec(path);
            if (!action) return send(res, 404, { error: "Not found." });
            const { status, value } = await answer(store, publisher, req.method ?? "GET", action[1] ?? "", await bodyOf(req));
            send(res, status, value);
          })();
        });
        server.httpServer?.once("listening", () => {
          const address = server.httpServer?.address();
          if (address && typeof address === "object") logger.info(`Edit the site at http://localhost:${address.port}/edit/`);
        });
      },
    },
  };
}
