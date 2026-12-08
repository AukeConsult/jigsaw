import express from "express";
import { getFirestore } from "firebase-admin/firestore";
import { Guests, GuestSpec, JigsawUserSpec, JigsawUsers, JIGSAW_GUESTS } from "../models";
import type { PlayStore } from "./plays";
import { apiRouter, askerOf, bad } from "../common/http";
import { REASONS } from "../models/shared/reasons";

// The guests an earlier version made (somebody who played without an account; an anonymous account is what such a visitor gets now, `anonymous.ts`): no guest is made any more. What is left is moving a guest's rounds
// into the account of the device, and removing the guests that are never used again.

/** The most guests removed at a time. */
const SWEEP_MAX = 3;

/** Where the guests are kept (Firestore in the app, memory in the tests). */
export interface GuestStore {
  get(id: string): Promise<GuestSpec | null>;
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
    async unusedSince(before, max) {
      return (await guests().where("lastUsedAt", "<", before).limit(max).get()).docs.map((d) => read(d.id, d.data())); // one field: no index needed
    },
    async remove(id) {
      await getFirestore().recursiveDelete(guests().doc(id));
    },
  };
}

/** Takes a guest away with its rounds. */
async function removeGuest(guests: GuestStore, plays: PlayStore, id: string): Promise<void> {
  await Promise.all((await plays.listOfUser(id)).map((r) => plays.remove(r.jigsawId, r.play.id)));
  await guests.remove(id);
}

/** Removes a few guests that have not been used for long. */
export async function sweepGuests(guests: GuestStore, plays: PlayStore, now: number): Promise<void> {
  for (const old of await guests.unusedSince(Guests.unusedBefore(now), SWEEP_MAX)) await removeGuest(guests, plays, old.id);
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
    if (!user) return bad(res, REASONS.noAccount, 404);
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
