import { randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import sharp from "sharp";
import { STORAGE_DIR } from "./env";

export const MAX_IMAGE = 3 * 1024 * 1024;
export const MAX_FILE = 1024 * 1024 * 1024;
const dir = (kind: "images" | "files") => path.join(/* turbopackIgnore: true */ STORAGE_DIR, kind);

// Stored names are always generated here. Rejecting anything else rules out path traversal.
const SAFE = { images: /^[a-f0-9]{32}\.webp$/, files: /^[a-f0-9]{32}\.bin$/ };
function locate(kind: "images" | "files", name: string) {
  if (!SAFE[kind].test(name)) throw new Error("Bad file name");
  return path.join(/* turbopackIgnore: true */ dir(kind), name);
}

/** Decodes and re-encodes, so only real pictures get through and hidden data is dropped. */
export async function saveImage(file: File) {
  if (file.size > MAX_IMAGE) throw new Error("Image must be 3 MB or smaller.");
  let out: Buffer;
  try {
    const img = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40_000_000 });
    const meta = await img.metadata();
    if (!["png", "jpeg", "webp"].includes(meta.format || "")) throw new Error();
    out = await img.rotate().resize(1200, 1200, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    throw new Error("Use a PNG, JPG or WebP image.");
  }
  const name = randomBytes(16).toString("hex") + ".webp";
  await mkdir(dir("images"), { recursive: true });
  await pipeline(Readable.from([out]), createWriteStream(locate("images", name)));
  return name;
}
export const readImage = (name: string) => readFile(locate("images", name));

export async function saveFile(body: ReadableStream<Uint8Array>) {
  const name = randomBytes(16).toString("hex") + ".bin";
  await mkdir(dir("files"), { recursive: true });
  const target = locate("files", name);
  let size = 0;
  const cap = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      size += chunk.length;
      cb(size > MAX_FILE ? new Error("File must be 1 GB or smaller.") : null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body as never), cap, createWriteStream(target, { mode: 0o600 }));
  } catch (e) {
    await rm(target, { force: true });
    throw e;
  }
  if (!size) { await rm(target, { force: true }); throw new Error("The file is empty."); }
  return { name, size };
}
export async function openFile(name: string) {
  const p = locate("files", name);
  const { size } = await stat(p);
  return { size, stream: Readable.toWeb(createReadStream(p)) as unknown as ReadableStream };
}
export const deleteStored = (kind: "images" | "files", name: string) => rm(locate(kind, name), { force: true });
