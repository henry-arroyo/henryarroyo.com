/**
 * Runs in AWS CodeBuild, after a release and whenever someone presses Publish in the live editor.
 * It builds this code with the live content, and touches nothing public until the build has passed every check.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { CloudFrontClient, CreateInvalidationCommand } from "@aws-sdk/client-cloudfront";
import { LambdaClient, UpdateFunctionCodeCommand } from "@aws-sdk/client-lambda";
import { DeleteObjectsCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { CONTENT, readFolder, writeFolder } from "../editor/local.ts";
import { bucket, getText, type Published } from "../editor/remote.ts";
import { versionOf, type Files } from "../editor/store.ts";
import { upgrade } from "../editor/upgrade.ts";

const need = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};
const [contentBucket, siteBucket] = [need("CONTENT_BUCKET"), need("SITE_BUCKET")];
const s3 = new S3Client({ forcePathStyle: Boolean(process.env.AWS_ENDPOINT_URL_S3) });
const run = (command: string, ...args: string[]) => execFileSync(command, args, { stdio: "inherit" });

// 1. Fit the live content to this code. The first release starts from the content in the repository.
const seed = readFolder(CONTENT);
async function fitted(): Promise<{ files: Files; tag: string; changed: boolean }> {
  const found = await getText(s3, contentBucket, "content.json");
  if (!found) console.log("No live content yet. Starting from the repository.");
  const live = found ? (JSON.parse(found.text) as Files) : seed;
  const { files, notes } = upgrade(live, seed);
  for (const note of notes) console.log(note);
  return { files, tag: found?.tag ?? "", changed: !found || versionOf(files) !== versionOf(live) };
}
const content = await fitted();
writeFolder(CONTENT, content.files);

// 2. Build and check everything.
run("npm", "run", "build");
run("npx", "esbuild", "editor/lambda.ts", "--bundle", "--platform=node", "--target=node22", "--format=esm", "--external:@aws-sdk/*", "--outfile=.lambda/index.mjs",
  "--banner:js=import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);");

// 3. The content and the editor's service change shape together. If the content needed changes and someone saved
// during the build, this stops here with nothing altered, and publishing again will include their work.
if (content.changed) await bucket(s3, contentBucket).write(content.files, content.tag);
if (process.env.EDIT_FUNCTION) {
  run("python3", "-m", "zipfile", "-c", ".lambda/code.zip", ".lambda/index.mjs");
  await new LambdaClient().send(new UpdateFunctionCodeCommand({ FunctionName: process.env.EDIT_FUNCTION, ZipFile: readFileSync(".lambda/code.zip") }));
}

// 4. Upload. New files go first and pages after them, so no page ever points at something missing.
const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".woff": "font/woff", ".bin": "application/octet-stream",
};
const files = readdirSync("dist", { recursive: true, encoding: "utf8" }).filter((f) => statSync(join("dist", f)).isFile());
files.sort((a, b) => Number(a.endsWith(".html")) - Number(b.endsWith(".html")));
for (const html of [false, true]) {
  await Promise.all(files.filter((f) => f.endsWith(".html") === html).map((Key) => s3.send(new PutObjectCommand({
    Bucket: siteBucket, Key, Body: readFileSync(join("dist", Key)), ContentType: types[extname(Key)] ?? "application/octet-stream",
    CacheControl: Key.startsWith("_astro/") ? "public, max-age=31536000, immutable" : "public, max-age=0, must-revalidate",
  }))));
}

// 5. Take down only what an earlier publish put there. Anything else in the bucket is not ours to delete.
const before = await getText(s3, contentBucket, "site-files.json");
const gone = before ? (JSON.parse(before.text) as string[]).filter((f) => !files.includes(f)) : [];
for (let i = 0; i < gone.length; i += 1000) {
  const { Errors = [] } = await s3.send(new DeleteObjectsCommand({ Bucket: siteBucket, Delete: { Objects: gone.slice(i, i + 1000).map((Key) => ({ Key })) } }));
  if (Errors.length) throw new Error(`Could not remove ${Errors.map((e) => e.Key).join(", ")}`);
}
const put = (Key: string, value: unknown) => s3.send(new PutObjectCommand({ Bucket: contentBucket, Key, Body: JSON.stringify(value), ContentType: "application/json" }));
await put("site-files.json", files);
if (process.env.DISTRIBUTION_ID) {
  await new CloudFrontClient().send(new CreateInvalidationCommand({
    DistributionId: process.env.DISTRIBUTION_ID, InvalidationBatch: { CallerReference: String(Date.now()), Paths: { Quantity: 1, Items: ["/*"] } },
  }));
}
await put("published.json", { version: versionOf(content.files), at: new Date().toISOString() } satisfies Published);
console.log(`Published ${files.length} files${gone.length ? ` and removed ${gone.length}` : ""}.`);
