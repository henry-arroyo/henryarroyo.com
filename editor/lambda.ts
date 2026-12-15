/** The live editor's service. API Gateway has already checked the sign-in before this runs. */
import { BatchGetBuildsCommand, CodeBuildClient, ListBuildsForProjectCommand, StartBuildCommand } from "@aws-sdk/client-codebuild";
import { S3Client } from "@aws-sdk/client-s3";
import { answer, type Publisher, type State } from "./api.ts";
import { bucket, getText, type Published } from "./remote.ts";
import { openStore, Refused, type Storage } from "./store.ts";
import { schemaOf } from "./upgrade.ts";
import { UPGRADES } from "./upgrades.ts";

const { CONTENT_BUCKET = "", BUILD_PROJECT = "" } = process.env;
const s3 = new S3Client();
const builds = new CodeBuildClient();

const content = bucket(s3, CONTENT_BUCKET);
/** For a few seconds in a release, this code and the content can disagree about the structure. Wait instead of guessing. */
const storage: Storage = {
  async read() {
    const found = await content.read();
    if (schemaOf(found.files) !== UPGRADES.length) throw new Refused("The site is being updated. Copy anything you typed, then try again in a minute.");
    return found;
  },
  write: content.write,
};

async function latest() {
  const { ids = [] } = await builds.send(new ListBuildsForProjectCommand({ projectName: BUILD_PROJECT, sortOrder: "DESCENDING" }));
  if (!ids[0]) return undefined;
  return (await builds.send(new BatchGetBuildsCommand({ ids: [ids[0]] }))).builds?.[0];
}

const publisher: Publisher = {
  async state(version): Promise<State> {
    const [build, found] = await Promise.all([latest(), getText(s3, CONTENT_BUCKET, "published.json")]);
    if (build?.buildStatus === "IN_PROGRESS") return "publishing";
    const published = found && (JSON.parse(found.text) as Published);
    if (published?.version === version) return "live";
    const failed = build && build.buildStatus !== "SUCCEEDED" && (!published || build.startTime!.toISOString() > published.at);
    return failed ? "failed" : "changed";
  },
  async start() {
    if ((await latest())?.buildStatus === "IN_PROGRESS") throw new Refused("It’s already publishing. Publish again when it finishes to include newer changes.");
    await builds.send(new StartBuildCommand({ projectName: BUILD_PROJECT }));
  },
};
const store = openStore(storage);

interface Event { rawPath: string; body?: string; isBase64Encoded?: boolean; requestContext: { http: { method: string } } }
export async function handler(event: Event) {
  const body = event.isBase64Encoded ? Buffer.from(event.body ?? "", "base64").toString("utf8") : (event.body ?? "");
  const { status, value } = await answer(store, publisher, event.requestContext.http.method, event.rawPath.replace(/^\/edit\/?/, ""), body);
  return { statusCode: status, headers: { "content-type": "application/json", "cache-control": "no-store" }, body: JSON.stringify(value) };
}
