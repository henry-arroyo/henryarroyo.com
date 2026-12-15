/** The editor's requests, shared by the dev server and the live one. */
import { Refused, type Content, type Store } from "./store.ts";

export type State = "local" | "live" | "changed" | "publishing" | "failed";
export interface Reply extends Content { state: State }
export interface Publisher { state(version: string): Promise<State>; start(): Promise<void> }

export async function answer(store: Store, publisher: Publisher, method: string, action: string, body: string): Promise<{ status: number; value: unknown }> {
  try {
    if (method === "POST") {
      const value = JSON.parse(body || "{}");
      if (action === "item") await store.saveItem(value);
      else if (action === "copy") await store.saveCopy(value);
      else if (action === "restore") await store.restore(value);
      else if (action === "publish") await publisher.start();
      else return { status: 404, value: { error: "Not found." } };
    } else if (method !== "GET" || action !== "") return { status: 404, value: { error: "Not found." } };
    const content = await store.read();
    return { status: 200, value: { ...content, state: await publisher.state(content.version) } satisfies Reply };
  } catch (error) {
    if (error instanceof Refused) return { status: 422, value: { error: error.message } };
    console.error(error);
    return { status: 500, value: { error: "Something went wrong on the server. Nothing was saved." } };
  }
}
