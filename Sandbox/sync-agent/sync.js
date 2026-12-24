// Optional: keeps a copy of a project in S3 when running on AWS.
// The main copy is always the checkpoints in MongoDB.
import fs from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client, paginateListObjectsV2 } from "@aws-sdk/client-s3";
import chokidar from "chokidar";

const { PROJECT_ID, S3_BUCKET, AWS_REGION, RESTORE_FROM_S3 } = process.env;
const ROOT = "/workspace";
const PREFIX = `${PROJECT_ID}/`;

if (!PROJECT_ID || !S3_BUCKET) {
  console.error("PROJECT_ID and S3_BUCKET are required");
  process.exit(1);
}

// Without keys in the environment the SDK uses the pod's IAM role, which is the better option on EKS.
const s3 = new S3Client({ region: AWS_REGION });
const keyFor = (file) => PREFIX + path.relative(ROOT, file).split(path.sep).join("/");
const isIgnored = (file) => /(^|\/)(node_modules|dist|\.[^/]+)(\/|$)/.test(path.relative(ROOT, file));

async function restore() {
  let count = 0;
  for await (const page of paginateListObjectsV2({ client: s3 }, { Bucket: S3_BUCKET, Prefix: PREFIX })) {
    for (const { Key } of page.Contents || []) {
      const target = path.resolve(ROOT, Key.slice(PREFIX.length));
      if (Key.endsWith("/") || !target.startsWith(ROOT + path.sep)) continue;
      const { Body } = await s3.send(new GetObjectCommand({ Bucket: S3_BUCKET, Key }));
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, await Body.transformToByteArray());
      count += 1;
    }
  }
  console.log(`Restored ${count} files from S3`);
}

async function mirror(event, file) {
  try {
    if (event === "add" || event === "change") {
      await s3.send(new PutObjectCommand({ Bucket: S3_BUCKET, Key: keyFor(file), Body: await fs.readFile(file) }));
    } else if (event === "unlink") {
      await s3.send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: keyFor(file) }));
    }
  } catch (error) {
    console.error(`Could not sync ${file}: ${error.message}`);
  }
}

if (RESTORE_FROM_S3 === "true") await restore().catch((error) => console.error(`Restore failed: ${error.message}`));
chokidar.watch(ROOT, { ignored: isIgnored, awaitWriteFinish: { stabilityThreshold: 300 } }).on("all", mirror);
console.log("Watching for changes");
process.on("SIGTERM", () => process.exit(0));
