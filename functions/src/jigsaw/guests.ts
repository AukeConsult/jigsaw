import { randomBytes } from "node:crypto";
import express from "express";
import { getFirestore } from "firebase-admin/firestore";
import { Guests, GuestSpec, GUEST_ID_PREFIX, GUEST_NAME, JigsawUserSpec, JigsawUsers, JIGSAW_GUESTS } from "../models";
import type { PlayStore } from "./plays";
import { apiRouter, askerOf, bad } from "../common/http";

// The guests: somebody who plays without an account (`models/shared/guest.ts`). A guest is one document in `jigsaw-guests`, never among the accounts, and its rounds are rounds like any other, with the guest's id
// as their player. What a guest may do is said in one place (`Guests.mayCall`, asked of every call that says it is a guest's).

/** The most guests removed when a new one is made: the old ones go a few at a time, so no function of its own is needed. */
const SWEEP_MAX = 3;
/** The most guests one address can make in an hour, and all addresses together, on one instance of the function (so it is a brake, not an exact limit). */
const PER_ADDRESS = 20;
const PER_INSTANCE = 500;
const HOUR = 60 * 60 * 1000;

/** Where the guests are kept (Firestore in the app, memory in the tests). */
export interface GuestStore {
  get(id: string): Promise<GuestSpec | null>;
  create(guest: GuestSpec): Promise<void>;
  /** the guest was used now; false when there is no such guest */
  used(id: string, at: number): Promise<boolean>;
  /** some guests that have not been used since this time */
  unusedSince(before: number, max: number): Promise<GuestSpec[]>;
  remove(id: string): Promise<void>;
}

export function firestoreGuestStore(): GuestStore {
  const guests = () => getFirestore().collection(JIGSAW_GUESTS);
  const read = (id: string, data: FirebaseFirestore.DocumentData): GuestSpec => ({ id, createdAt: data.createdAt, lastUsedAt: data.lastUsedAt });
  return {
    async get(id) {
      const doc = await guests().doc(id).get();
      return doc.exists ? read(id, doc.data()!) : null;
    },
    async create({ id, ...guest }) {
      await guests().doc(id).create(guest);
    },
    async used(id, at) {
      try {
        await guests().doc(id).update({ lastUsedAt: at });
        return true;
      } catch (err) {
        if ((err as { code?: number }).code === 5) return false; // 5: there is no such document
        throw err;
      }
    },
    async unusedSince(before, max) {
      return (await guests().where("lastUsedAt", "<", before).limit(max).get()).docs.map((d) => read(d.id, d.data())); // one field: no index needed
    },
    async remove(id) {
      await getFirestore().recursiveDelete(guests().doc(id));
    },
  };
}

/** The account a round of this player is started for: a guest has only its id and the name its rounds carry. Nothing when there is no such guest. */
export const guestAccount = async (guests: GuestStore, id: string): Promise<{ id: string; name: string } | null> => (Guests.isId(id) && (await guests.get(id)) ? { id, name: GUEST_NAME } : null);

/** In front of the API: a call that says it is a guest's does only what a guest may (reading, and playing). */
export const guestGate: express.RequestHandler = (req, res, next) => {
  if (!Guests.isId(askerOf(req)) || Guests.mayCall(req.method, req.path)) return next();
  res.status(403).json({ error: "A guest can only play: make an account for this.", code: "guest" });
};

/** Counts what is asked of it within an hour, by key. */
class Brake {
  private readonly counted = new Map<string, number>();
  private since = 0;

  constructor(private readonly now: () => number) {}

  /** Whether this is more than `max` of the key in the hour. */
  over(key: string, max: number): boolean {
    if (this.now() - this.since >= HOUR) {
      this.counted.clear();
      this.since = this.now();
    }
    const count = (this.counted.get(key) ?? 0) + 1;
    this.counted.set(key, count);
    return count > max;
  }
}

/** Takes a guest away with its rounds. */
async function removeGuest(guests: GuestStore, plays: PlayStore, id: string): Promise<void> {
  await Promise.all((await plays.listOfUser(id)).map((r) => plays.remove(r.jigsawId, r.play.id)));
  await guests.remove(id);
}

/** `/jigsaw-guests`: POST makes a guest ({id}); POST /:id/used says the guest is still here (404 when it is gone). */
export function guestsRouter(guests: GuestStore, plays: PlayStore, now: () => number = Date.now): express.Router {
  const router = apiRouter();
  const brake = new Brake(now);

  router.post("/", async (req, res) => {
    // the address as Hosting says it (anybody calling the function itself can write what they like: this is a brake against a flood, not a lock)
    const address = req.get("fastly-client-ip") || req.get("x-forwarded-for")?.split(",")[0].trim() || req.ip || "";
    if (brake.over(`address ${address}`, PER_ADDRESS) || brake.over("all", PER_INSTANCE)) return bad(res, "Too many guests just now: try again later, or make an account.", 429);
    try {
      for (const old of await guests.unusedSince(Guests.unusedBefore(now()), SWEEP_MAX)) await removeGuest(guests, plays, old.id);
    } catch (err) {
      console.error("Could not remove old guests", err); // never a reason to refuse a new one
    }
    const guest: GuestSpec = { id: GUEST_ID_PREFIX + randomBytes(18).toString("base64url"), createdAt: now(), lastUsedAt: now() };
    await guests.create(guest);
    res.status(201).json({ id: guest.id });
  });

  router.post("/:id/used", async (req, res) => {
    if (!Guests.isId(req.params.id) || !(await guests.used(req.params.id, now()))) return bad(res, "No such guest.", 404);
    res.status(204).end();
  });

  return router;
}

/**
 * `POST /jigsaw-users/:id/take-guest {guestId}`: **the rounds of a guest become the account's**, when the person who played as a guest makes an account. The gate has seen that the call may act as the account (the
 * address), and knowing the guest's id is what says the rounds are the person's. **A round nobody has moved a piece in moves too** (its first move may still be on its way, and it is shown nowhere until one has arrived). A round of a picture the account has a round on already stays the guest's, unless nothing was moved in it; with none left, the guest is removed.
 */
export function takeGuestRouter(guests: GuestStore, plays: PlayStore, userOf: (id: string) => Promise<JigsawUserSpec | null>): express.Router {
  const router = apiRouter({ mergeParams: true });
  router.post("/", async (req, res) => {
    const userId = String((req.params as { id?: string }).id);
    const guestId = (req.body as { guestId?: unknown } | undefined)?.guestId;
    if (askerOf(req) !== userId) return bad(res, "Only the account itself can take the rounds of a guest.", 403);
    const user = JigsawUsers.idError(userId) ? null : await userOf(userId);
    if (!user) return bad(res, "No such account.", 404);
    if (!Guests.isId(guestId) || !(await guests.get(guestId))) return bad(res, "No such guest.", 404);
    const mine = new Set((await plays.listOfUser(userId)).map((r) => r.jigsawId));
    const theirs = await plays.listOfUser(guestId);
    const free = theirs.filter((r) => !mine.has(r.jigsawId));
    await Promise.all(free.map((r) => plays.update(r.jigsawId, r.play.id, (cur) => ({ ...cur, play: { ...cur.play, userId: user.id, userName: user.name } }))));
    const held = theirs.filter((r) => mine.has(r.jigsawId));
    await Promise.all(held.filter((r) => r.play.fresh).map((r) => plays.remove(r.jigsawId, r.play.id)));
    const kept = held.filter((r) => !r.play.fresh).length;
    if (!kept) await guests.remove(guestId);
    res.json({ moved: free.filter((r) => !r.play.fresh).length, kept }); // (counted: the rounds that have been played)
  });
  return router;
}
