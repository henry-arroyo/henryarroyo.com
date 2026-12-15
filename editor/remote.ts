/** The live site's content: one private S3 object, replaced whole and only if nobody else replaced it first. */
import { GetObjectCommand, PutObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { Refused, type Files, type Storage } from "./store.ts";

const is = (error: unknown, ...names: string[]) => error instanceof Error && names.includes(error.name);

export async function getText(s3: S3Client, Bucket: string, Key: string): Promise<{ text: string; tag: string } | null> {
  try {
    const object = await s3.send(new GetObjectCommand({ Bucket, Key }));
    return { text: await object.Body!.transformToString(), tag: object.ETag! };
  } catch (error) {
    if (is(error, "NoSuchKey", "NotFound")) return null;
    throw error;
  }
}

export interface Published { version: string; at: string }

export function bucket(s3: S3Client, name: string) {
  const storage: Storage = {
    async read() {
      const found = await getText(s3, name, "content.json");
      if (!found) throw new Refused("There is no live content yet. The first release creates it.");
      return { files: JSON.parse(found.text) as Files, tag: found.tag };
    },
    async write(files, tag) {
      try {
        await s3.send(new PutObjectCommand({
          Bucket: name, Key: "content.json", Body: JSON.stringify(files, null, 1), ContentType: "application/json",
          ...(tag ? { IfMatch: tag } : { IfNoneMatch: "*" }),
        }));
      } catch (error) {
        if (is(error, "PreconditionFailed", "ConditionalRequestConflict")) throw new Refused("Something else saved at the same moment. Copy anything you typed, then reload.");
        throw error;
      }
    },
  };
  return storage;
}
