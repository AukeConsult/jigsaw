import { createCipheriv, createHmac, timingSafeEqual } from "node:crypto";
import express from "express";
import { NO_OWNER } from "../models";
import { askerOf } from "../common/http";
import type { SecretSource } from "./view-key";

// **No answer says another account's id.** For an account that needs no login the id is all it takes to act as it, so whoever asks gets a stand-in for the ids of others (`p.<…>`): the same one every time for the same
// account, so names can be looked up and the pictures of one publisher still found, but nothing can be done as that account with it: only the server can turn it back, and only where it is asked about, never as the
// account that acts. Whoever asks gets their own id as it is, and an admin, who looks after accounts, gets them all.
// **The one exception is the directory of accounts** (`/jigsaw-users`: the list an account is chosen from, and finding one by its alias), where an open account is there to be chosen.

/** What a stand-in begins with: no account has a dot in its id, so the two are never taken for each other. */
const PREFIX = "p.";
/** The bytes of the check in front of the encrypted id (it is also what makes the same id give the same stand-in). */
const CHECK = 10;

/** The stand-ins: made, and turned back. */
export class PublicIds {
  constructor(private readonly secret: SecretSource) {}

  private async keys(): Promise<{ check: Buffer; hide: Buffer }> {
    const secret = await this.secret(); // its own texts in front: never the same as a key of a picture or of a link, though the secret is the same
    const of = (what: string) => createHmac("sha256", secret).update(`public-id.${what}`).digest();
    return { check: of("check"), hide: of("hide") };
  }

  private static crypt(key: Buffer, check: Buffer, data: Buffer): Buffer {
    return createCipheriv("aes-256-ctr", key, Buffer.concat([check, Buffer.alloc(16 - CHECK)])).update(data);
  }

  async standIn(id: string): Promise<string> {
    const keys = await this.keys();
    const check = createHmac("sha256", keys.check).update(id).digest().subarray(0, CHECK);
    return PREFIX + Buffer.concat([check, PublicIds.crypt(keys.hide, check, Buffer.from(id))]).toString("base64url");
  }

  /** The id a stand-in stands for; anything else (also a stand-in that was made up) is given back as it is. */
  async idOf(value: string): Promise<string> {
    if (!value.startsWith(PREFIX)) return value;
    const bytes = Buffer.from(value.slice(PREFIX.length), "base64url");
    if (bytes.length <= CHECK) return value;
    const keys = await this.keys();
    const check = bytes.subarray(0, CHECK);
    const id = PublicIds.crypt(keys.hide, check, bytes.subarray(CHECK)).toString();
    return timingSafeEqual(createHmac("sha256", keys.check).update(id).digest().subarray(0, CHECK), check) ? id : value;
  }
}

/** The fields that hold the id of an account. `owners` (a list of ids, or of choices of a filter, each with its id) is the third. */
const ID_FIELDS = new Set(["userId", "ownerUid"]);

/** A copy of the answer with every account id replaced by what `swap` says; every id found is told to `seen`. */
function replaced(value: unknown, swap: (id: string) => string, field = ""): unknown {
  if (typeof value === "string") return ID_FIELDS.has(field) || field === "owners" ? swap(value) : value;
  if (Array.isArray(value)) {
    if (field !== "owners") return value.map((item) => replaced(item, swap, field));
    return value.map((item) => (typeof item === "string" ? swap(item) : { ...(replaced(item, swap) as object), ...(typeof item?.id === "string" ? { id: swap(item.id) } : {}) }));
  }
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, replaced(inner, swap, name)]));
}

/**
 * In front of every route of the API: stand-ins in a question (`?owners=`, `?ids=`) are turned back, and the ids of others in an answer are replaced. (What was asked for by a stand-in is answered under it.)
 */
export function hideAccountIds(ids: PublicIds, isAdmin: (me: string | undefined) => Promise<boolean>): express.RequestHandler {
  return async (req, res, next) => {
    try {
      /** the ids that were asked for by a stand-in (`?ids=`), each with it */
      const asked = new Map<string, string>();
      for (const name of ["owners", "ids"]) {
        const given = req.query[name];
        if (typeof given !== "string") continue;
        const real = await Promise.all(given.split(",").map(async (one) => ({ one, id: await ids.idOf(one) })));
        if (name === "ids") for (const { one, id } of real) if (id !== one) asked.set(id, one);
        req.query[name] = real.map((r) => r.id).join(",");
      }
      const me = askerOf(req);
      const send = res.json.bind(res);
      res.json = (body: unknown) => {
        void (async () => {
          const plain = body === undefined ? undefined : (JSON.parse(JSON.stringify(body)) as unknown);
          const others = new Set<string>();
          replaced(plain, (id) => (id && id !== me && id !== NO_OWNER && !id.startsWith(PREFIX) ? (others.add(id), id) : id));
          const accounts = asked.size && Array.isArray(plain) ? (plain as { id?: string }[]).map((a) => (a.id && asked.has(a.id) ? { ...a, id: asked.get(a.id) } : a)) : plain;
          if (!others.size || (await isAdmin(me))) return void send(accounts);
          const standIns = new Map(await Promise.all([...others].map(async (id) => [id, await ids.standIn(id)] as const)));
          send(replaced(accounts, (id) => standIns.get(id) ?? id));
        })().catch(next); // never the ids as they are because a stand-in could not be made
        return res;
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}
