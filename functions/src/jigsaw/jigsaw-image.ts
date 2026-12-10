import { createHash } from "crypto";
import { DocumentReference, getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import express from "express";
import { JIGSAW, MAX_ORIGINAL_BYTES, THUMB_MAX_SIDE } from "../models";
import { apiRouter, bad } from "../common/http";
import { thumbnail } from "./thumbnail";
import { REASONS } from "../models/shared/reasons";

// The file of a jigsaw: its background picture. It is kept in Firebase Storage under `jigsaw/<id of the
// jigsaw>/`, the way Seven Friends keeps its files: written and read by the backend only (the Admin SDK ignores the storage rules, which let nobody
// in, so they are not touched), the app sends the bytes as the request body, the type is found from the first bytes (never from what the app says), and
// a file comes back through the API. What describes the jigsaw (its settings, its pieces and where they are) is in Firestore.

/** The folder of the files of the jigsaws in the bucket: `jigsaw/<id>/picture`. */
export const JIGSAW_ROOT = "jigsaw";
/**
 * **How long a browser may use its copy of a picture without asking** (seconds): a day, the same for the picture, its small copy and the picture of an account. After that it asks, and is answered "not changed"
 * when its copy is still good (not through Hosting: there the whole file comes again, see `docs/guide/files-and-storage.md`). A picture that is stored anew has another address (`PictureVersions`), so an old copy is never drawn for it; one that is removed or made private stays at most this long in a
 * browser that has it.
 */
export const BROWSER_KEEP_SECONDS = 24 * 60 * 60;
const KEPT = `private, max-age=${BROWSER_KEEP_SECONDS}`;
/** For the original: it is read to cut the picture anew, so it is never used without asking. */
const ASK_ALWAYS = "private, no-cache";
/** The biggest background picture, in bytes. */
export const MAX_PICTURE_BYTES = 5 * 1024 * 1024;

/** A stored file: its bytes and type, and a tag that changes when the file does. */
export interface Picture {
  data: Buffer;
  mime: string;
  etag: string;
}

/** Where the background pictures are kept (Storage in the app, memory in the tests). */
export interface ImageStore {
  put(id: string, data: Buffer, mime: string): Promise<void>;
  get(id: string): Promise<Picture | null>;
  /** takes the picture away; nothing there is fine */
  remove(id: string): Promise<void>;
  /** the tag of the file, **without reading it** (null: there is no such file). A fake store may leave it out: the file is read then. */
  tag?(id: string): Promise<string | null>;
}

/** Where the small copies of the pictures are kept: each with the tag of the picture it was made of, so one of a picture that has been replaced is never given. */
export interface ThumbStore {
  /** the copy made of the picture with this tag, or null */
  get(id: string, of: string): Promise<Buffer | null>;
  put(id: string, data: Buffer, of: string): Promise<void>;
  remove(id: string): Promise<void>;
}

/** The ids are Firestore ids (letters, digits, - and _). */
export const isPictureId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{8,40}$/.test(v);

/** The type of a picture by its first bytes (jpeg, png or webp), or null: whatever the app says is not trusted. */
export function pictureType(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

/** The tag of a file: it changes when the bytes do. */
export const etagOf = (data: Buffer) => createHash("md5").update(data).digest("hex");

/** The bucket of the project: a picture is the file `<root>/<id>/<name>` (the background pictures of the jigsaws under `jigsaw/`, with the picture they were cut from as `original` beside them; the pictures of the accounts under `jigsaw/accounts/`). */
export function storageImageStore(root: string = JIGSAW_ROOT, name: "picture" | "original" = "picture"): ImageStore {
  const file = (id: string) => getStorage().bucket().file(`${root}/${id}/${name}`);
  return {
    async put(id, data, mime) {
      await file(id).save(data, { contentType: mime, resumable: false, metadata: { cacheControl: "private, no-cache" } });
    },
    get: (id) => readStoredFile(file(id)),
    async remove(id) {
      await file(id).delete({ ignoreNotFound: true });
    },
    async tag(id) {
      const meta = await metadataOf(file(id));
      if (!meta) return null;
      // the MD5 the bucket keeps of every file is the tag `etagOf` makes of its bytes (a file with none is read)
      return meta.md5Hash ? Buffer.from(meta.md5Hash, "base64").toString("hex") : ((await readStoredFile(file(id)))?.etag ?? null);
    },
  };
}

/** The small copies in the bucket: `<root>/<id>/thumb`. */
export function storageThumbStore(root: string = JIGSAW_ROOT): ThumbStore {
  const file = (id: string) => getStorage().bucket().file(`${root}/${id}/thumb`);
  return {
    async get(id, of) {
      if ((await metadataOf(file(id)))?.metadata?.of !== of) return null;
      return (await readStoredFile(file(id)))?.data ?? null;
    },
    async put(id, data, of) {
      await file(id).save(data, { contentType: "image/jpeg", resumable: false, metadata: { cacheControl: "private, no-cache", metadata: { of } } });
    },
    async remove(id) {
      await file(id).delete({ ignoreNotFound: true });
    },
  };
}

/** What the bucket says about a file, null when it is not there. */
async function metadataOf(file: { getMetadata(): Promise<unknown[]> }): Promise<{ md5Hash?: string; metadata?: { of?: string } } | null> {
  try {
    return (await file.getMetadata())[0] as { md5Hash?: string; metadata?: { of?: string } };
  } catch (err: any) {
    if (err?.code === 404) return null;
    throw err;
  }
}

/** A file of the bucket with its type and tag; null when it is not there. */
export async function readStoredFile(file: { download(): Promise<[Buffer]>; getMetadata(): Promise<unknown[]> }): Promise<Picture | null> {
  try {
    const [[data], [meta]] = await Promise.all([file.download(), file.getMetadata()]);
    return { data, mime: String((meta as { contentType?: unknown }).contentType ?? "application/octet-stream"), etag: etagOf(data) };
  } catch (err: any) {
    if (err?.code === 404) return null;
    throw err;
  }
}

/** A stored picture as the answer: asked for again with the tag it has (304), used by the browser without asking only as `cache` says, and never taken for anything but what it is. */
export function sendPicture(req: express.Request, res: express.Response, picture: Picture, cache: string = KEPT): void {
  if (unchanged(req, res, picture.etag, cache)) return;
  res.set({ "Content-Type": picture.mime, "Content-Length": String(picture.data.length) });
  res.end(req.method === "HEAD" ? undefined : picture.data);
}

/** The file kept under this key as the answer: "not changed" (304) when the browser has the one with the tag the store says, **without reading the file**; else the file, or 404. */
export async function sendStored(req: express.Request, res: express.Response, key: string, store: ImageStore, cache: string = KEPT): Promise<void> {
  if (req.headers["if-none-match"] && store.tag) {
    const tag = await store.tag(key);
    if (tag && req.headers["if-none-match"] === `"${tag}"`) return void unchanged(req, res, tag, cache);
  }
  const picture = await store.get(key);
  if (!picture) {
    bad(res, "No picture.", 404);
    return;
  }
  sendPicture(req, res, picture, cache);
}

/** The small copy (`THUMB_MAX_SIDE`) of the picture kept under this key: made when it is first asked for and kept, made anew when the picture has been replaced; the picture itself when no copy can be made. */
export async function sendThumb(req: express.Request, res: express.Response, key: string, images: ImageStore, thumbs: ThumbStore): Promise<void> {
  const of = images.tag ? await images.tag(key) : ((await images.get(key))?.etag ?? null);
  if (!of) return void bad(res, "No picture.", 404);
  const tag = `${of}-${THUMB_MAX_SIDE}`; // another size would be another copy
  if (unchanged(req, res, tag)) return;
  let data = await thumbs.get(key, tag);
  if (!data) {
    const picture = await images.get(key);
    if (!picture) return void bad(res, "No picture.", 404);
    try {
      data = await thumbnail(picture.data);
    } catch (err) {
      console.warn(`No small copy of the picture of ${key}: the picture itself is given`, err);
      res.removeHeader("ETag"); // the tag is the small one's
      return sendPicture(req, res, picture);
    }
    await thumbs.put(key, data, tag).catch((err) => console.warn(`The small copy of the picture of ${key} was not kept`, err));
  }
  res.set({ "Content-Type": "image/jpeg", "Content-Length": String(data.length) });
  res.end(req.method === "HEAD" ? undefined : data);
}

/** Says what a picture is kept as, and answers "not changed" (304) when the browser has the one with this tag: true then. */
function unchanged(req: express.Request, res: express.Response, tag: string, cache: string = KEPT): boolean {
  const etag = `"${tag}"`;
  res.set({ "Cache-Control": cache, ETag: etag, "X-Content-Type-Options": "nosniff" });
  if (req.headers["if-none-match"] !== etag) return false;
  res.status(304).end();
  return true;
}

/** Whether a jigsaw document is there (a picture or a piece belongs to a jigsaw that exists). */
export const firestoreJigsawExists = async (id: string): Promise<boolean> => documentExists(getFirestore().collection(JIGSAW).doc(id));

/** Whether a document is there, read with no fields: a jigsaw document can be big, and only its being there is wanted. */
export const documentExists = async (ref: DocumentReference): Promise<boolean> => (await ref.firestore.getAll(ref, { fieldMask: [] }))[0].exists;

/**
 * PUT /jigsaw-image/:id: the picture of a jigsaw (the request body is the file, replacing one that is there; 404 when there is no such jigsaw; the answer says `pictureAt`, the new part of its address).
 * GET (and HEAD): the file, or 404. **`/jigsaw-image/:id/original`** is the same for the whole picture it was cut from, so the cut can be made anew: **only its owner (or an admin) reads it** (the app asks that before
 * these routes), since it shows what was cut away. (Both go when the jigsaw is deleted.)
 * **GET `/jigsaw-image/:id/thumb`** is the small copy the tiles and lists show (`THUMB_MAX_SIDE`): made when it is first asked for and kept, and made anew when the picture has been replaced; the picture itself
 * when no copy can be made. Whether the browser's copy of either is still good is answered **without reading the file**.
 */
export function jigsawImageRouter(
  images: ImageStore,
  originals: ImageStore,
  exists: (id: string) => Promise<boolean>,
  thumbs: ThumbStore,
  /** a picture of a jigsaw was stored: keeps when, with the jigsaw, and says it */
  stored: (id: string) => Promise<number>,
): express.Router {
  const router = apiRouter();

  router.use("/:id", (req, res, next) => {
    if (!isPictureId(req.params.id)) {
      bad(res, "Not a jigsaw id.");
      return;
    }
    next();
  });

  const keep = (store: ImageStore, kept?: (id: string) => Promise<number>): express.RequestHandler => async (req, res) => {
    const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!bytes.length) {
      bad(res, "Send the picture as the request body.");
      return;
    }
    const mime = pictureType(bytes);
    if (!mime) {
      bad(res, REASONS.unsupported, 415);
      return;
    }
    if (!(await exists(req.params.id))) {
      bad(res, REASONS.noJigsaw, 404);
      return;
    }
    await store.put(req.params.id, bytes, mime);
    res.json({ mime, bytes: bytes.length, etag: etagOf(bytes), ...(kept ? { pictureAt: await kept(req.params.id) } : {}) });
  };
  const give = (store: ImageStore, cache: string = KEPT): express.RequestHandler => (req, res) => sendStored(req, res, req.params.id, store, cache);
  const small: express.RequestHandler = (req, res) => sendThumb(req, res, req.params.id, images, thumbs);

  router.put("/:id", express.raw({ type: () => true, limit: MAX_PICTURE_BYTES }), keep(images, stored));
  router.put("/:id/original", express.raw({ type: () => true, limit: MAX_ORIGINAL_BYTES }), keep(originals));
  router.get("/:id", give(images));
  router.get("/:id/thumb", small);
  router.get("/:id/original", give(originals, ASK_ALWAYS));

  return router;
}
