import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import express from "express";
import { getFirestore } from "firebase-admin/firestore";
import { JigsawSpec, JigsawVisibilities } from "../models";
import { isPictureId } from "./jigsaw-image";
import { isPlayId } from "./plays";
import { apiRouter, askerOf, bad } from "../common/http";

// **A link to one picture that opens it for whoever gets it**: the owner of a private picture sends it, and the person who has it may see that picture and play it, and nothing else. The link carries a key, worked out
// from the id of the picture with a secret only the server has: **the key itself is never kept**. **A link cannot be stopped** (a button that made a new one was removed on 2026-12-01; the `.0` in the key is the number it
// raised, kept so the links sent keep working): the picture is made hidden or deleted. The page sends the key with what it asks about that picture (the header `X-Jigsaw-Share`), never in the address of a call
// to the API. **The link that is posted is the one exception** (`share-page.ts`): a social site has to read the picture for its preview, so that address carries the key (`?k=`).
// It opens nothing hidden and nothing of an account without a name. **A picture of a package is shared like any other: whoever has the package may ask for its key and send its link** (the link shows the picture and its rounds to anybody, and **its key lets
// whoever holds it start a round of it without the package**, as the id of a round does: `mayStart` of the plays asks the request), except for a hidden package (`noShare`, in the route below).
//
// **The link of a challenge opens the same, with the id of its round for a key**: whoever holds the id of a round may see its picture and play it, also when both are private. The page sends it in the header
// `X-Jigsaw-Round`. It works while that round is there (deleting it stops it).

/** Where the secret comes from: it is made once and kept (Firestore in the app, a plain text in the tests). */
export type SecretSource = () => Promise<string>;

/** The secret of the keys: a random text in the document `jigsaw-config/view-key` (the name it has had from the start, so the links sent keep working), made the first time it is needed and read once for each instance of the function. */
export function firestoreSecret(): SecretSource {
  let known: Promise<string> | null = null;
  return () => {
    known ??= (async () => {
      const ref = getFirestore().collection("jigsaw-config").doc("view-key");
      return getFirestore().runTransaction(async (tx) => {
        const kept = (await tx.get(ref)).data()?.secret;
        if (typeof kept === "string" && kept.length >= 32) return kept;
        const made = randomBytes(32).toString("base64url");
        tx.set(ref, { secret: made, createdAt: Date.now() });
        return made;
      });
    })();
    known.catch(() => (known = null)); // a read that failed is tried again
    return known;
  };
}

/** The header a call carries the key of a link in. */
export const SHARE_HEADER = "X-Jigsaw-Share";

/** The keys of the links: made for a picture, and checked. */
export class ShareKeys {
  constructor(
    private readonly secret: SecretSource,
    /** whether the account has no name: nothing of such an account is shared */
    private readonly nameless: (ownerUid: string) => Promise<boolean>,
    /** the round of this id of the picture, or nothing */
    private readonly roundOf: (jigsawId: string, playId: string) => Promise<{ userName?: string } | null>,
  ) {}

  /** Whether the picture's owner is an account that shares nothing. */
  async keptToItself(jigsaw: { ownerUid?: string }): Promise<boolean> {
    return !!jigsaw.ownerUid && (await this.nameless(jigsaw.ownerUid));
  }

  async keyFor(jigsawId: string): Promise<string> {
    return createHmac("sha256", await this.secret()).update(`share.${jigsawId}.0`).digest("base64url").slice(0, 32);
  }

  /** Whether a link with this key opens this picture now: the right key, and a picture a link can open (not a hidden one). */
  async opens(jigsaw: { id: string; visibility?: string; ownerUid?: string }, key: unknown): Promise<boolean> {
    if (typeof key !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(key) || !ShareKeys.shareable(jigsaw)) return false;
    return timingSafeEqual(Buffer.from(await this.keyFor(jigsaw.id)), Buffer.from(key)) && !(await this.keptToItself(jigsaw));
  }

  /** Whether the id of a round opens this picture now: a round of it that is there, of an account with a name, and a picture a link can open. */
  async opensByRound(jigsaw: { id: string; visibility?: string; ownerUid?: string }, playId: unknown): Promise<boolean> {
    if (!isPlayId(playId) || !ShareKeys.shareable(jigsaw)) return false;
    const round = await this.roundOf(jigsaw.id, playId);
    return !!round && round.userName !== "" && !(await this.keptToItself(jigsaw)); // an account without a name shares nothing
  }

  /** A link can be made for a picture that is private or public: not a hidden one. */
  static shareable(jigsaw: { visibility?: string }): boolean {
    return !JigsawVisibilities.restricted(jigsaw.visibility) || jigsaw.visibility === "owner";
  }
}

/** `/jigsaw/:id/share`: GET gives the key of the picture's link. Its owner, and for a picture of a package whoever has the package (the header `X-Jigsaw-User`; `mayShare`); for anyone else the picture's link is not there, **an admin too, also one who has gone into the owner's account** (`inOthersAccount`, said by the gate). */
export function shareLinkRouter(keys: ShareKeys, jigsawById: (id: string) => Promise<JigsawSpec | null>, mayShare: (jigsaw: JigsawSpec, me: string) => Promise<boolean>, noShare: (jigsaw: JigsawSpec) => Promise<boolean>): express.Router {
  const router = apiRouter({ mergeParams: true });
  router.get("/", async (req, res) => {
    try {
      const id = String((req.params as { id?: string }).id);
      const me = askerOf(req);
      const jigsaw = isPictureId(id) ? await jigsawById(id) : null;
      if (!jigsaw || !me || res.locals.inOthersAccount || !(await mayShare(jigsaw, me))) return bad(res, "No such jigsaw.", 404);
      if (!ShareKeys.shareable(jigsaw) || (await noShare(jigsaw)) || (await keys.keptToItself(jigsaw))) return bad(res, "A hidden picture, a picture of a hidden package and a picture of an account without a name have no link to send.", 409);
      res.json({ key: await keys.keyFor(id) });
    } catch (err) {
      console.error("Could not make a link to a picture", err);
      bad(res, "Try again.", 503);
    }
  });
  return router;
}
