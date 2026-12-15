/**
 * `npm run release` sends the committed code to AWS, which builds it with the live content and publishes it.
 * `npm run release -- --check` only tests the code against the live content. `npm run content:pull` copies the live content here.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CodeBuildClient, StartBuildCommand } from "@aws-sdk/client-codebuild";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { CONTENT, readFolder, writeFolder } from "../editor/local.ts";
import { getText } from "../editor/remote.ts";
import { Refused, type Files } from "../editor/store.ts";
import { upgrade } from "../editor/upgrade.ts";

const { CONTENT_BUCKET, BUILD_PROJECT } = process.env;
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();

async function main() {
  if (!CONTENT_BUCKET || !BUILD_PROJECT) throw new Refused("Set CONTENT_BUCKET and BUILD_PROJECT in .env first. The README says where they come from.");
  const s3 = new S3Client();
  const found = await getText(s3, CONTENT_BUCKET, "content.json");
  const live = found && (JSON.parse(found.text) as Files);

  if (process.argv.includes("--pull")) {
    if (!live) throw new Refused("There is no live content yet.");
    if (git("status", "--porcelain", "src/content")) throw new Refused("src/content has changes that aren’t committed. Commit or discard them first, because this replaces them.");
    writeFolder(CONTENT, live);
    return console.log("src/content now matches the live site.");
  }
  if (live) {
    const { notes } = upgrade(live, readFolder(CONTENT));
    for (const note of notes) console.log(note);
    console.log("This code fits the live content.");
  } else console.log("There is no live content yet. This release will start it from src/content.");
  if (process.argv.includes("--check")) return;

  if (git("status", "--porcelain")) throw new Refused("Commit your changes first. A release sends the last commit.");
  const zip = join(mkdtempSync(join(tmpdir(), "release-")), "source.zip");
  // dist/ is built again on the other side.
  git("archive", "--format=zip", `--output=${zip}`, "HEAD", "--", ".", ":(exclude)dist");
  await s3.send(new PutObjectCommand({ Bucket: CONTENT_BUCKET, Key: "source.zip", Body: readFileSync(zip) }));
  const { build } = await new CodeBuildClient().send(new StartBuildCommand({ projectName: BUILD_PROJECT }));
  console.log(`Release ${git("rev-parse", "--short", "HEAD")} is building. Watch it with:\naws codebuild batch-get-builds --ids ${build?.id} --query "builds[0].[buildStatus,currentPhase]"`);
}

main().catch((error) => {
  console.error(error instanceof Refused ? error.message : error);
  process.exit(1);
});
