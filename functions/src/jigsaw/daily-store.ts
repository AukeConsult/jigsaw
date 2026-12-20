import { FieldPath, getFirestore } from "firebase-admin/firestore";
import express from "express";
import { DailyEntry, DailyPictures, JigsawSummary, REASONS } from "../models";
import { apiRouter, askerOf, bad } from "../common/http";
import type { JigsawSearchStore } from "./jigsaw-search";

// What an admin chose for the daily picture (`DailyPictures`): one document for each day, **named by the date**, so there can never be two for a day. The service reads only the one of today, and the admin lists those from
// today on. The collection `jigsaw-daily` is the jigsaw's own.

/** Where the choices are kept (Firestore in the app, a small fake in the tests). */
export interface DailyStore {
  /** the choice for a day, or null */
  get(date: string): Promise<DailyEntry | null>;
  /** the choices from this day on, the earliest first */
  from(date: string): Promise<DailyEntry[]>;
  /** keeps the choice for its day, in place of the one that was there */
  put(entry: DailyEntry): Promise<void>;
  /** takes the choice for a day away; false when there was none */
  remove(date: string): Promise<boolean>;
}

/** The most days ahead that are listed (a choice further away is kept, and shown when it comes near). */
const LISTED_MAX = 400;

export function firestoreDaily(collection = "jigsaw-daily"): DailyStore {
  const docs = () => getFirestore().collection(collection);
  return {
    async get(date) {
      const found = await docs().doc(date).get();
      return found.exists ? DailyPictures.fromStored(date, found.data()) : null;
    },
    async from(date) {
      const found = await docs().orderBy(FieldPath.documentId()).startAt(date).limit(LISTED_MAX).get();
      return found.docs.flatMap((d) => DailyPictures.fromStored(d.id, d.data()) ?? []);
    },
    async put(entry) {
      await docs().doc(entry.date).set(DailyPictures.stored(entry));
    },
    async remove(date) {
      const ref = docs().doc(date);
      if (!(await ref.get()).exists) return false;
      await ref.delete();
      return true;
    },
  };
}

/**
 * **The admin's part of the daily picture** (mounted at `/jigsaw-daily`, an admin only): `GET /` the choices from today on, each with its picture; `PUT /:date` chooses for a day (the same checks as the page,
 * `DailyPictures.entryError`; a day that has one gets this one in its place); `DELETE /:date` takes a choice away, and the day gets one by chance again.
 */
export function dailyRouter(deps: { store: DailyStore; search: JigsawSearchStore; isAdmin: (me: string | undefined) => Promise<boolean>; now: () => number }): express.Router {
  const router = apiRouter();
  const admin = async (req: express.Request, res: express.Response): Promise<boolean> => {
    if (await deps.isAdmin(askerOf(req))) return true;
    bad(res, REASONS.adminOnly, 403);
    return false;
  };
  router.get("/", async (req, res) => {
    if (!(await admin(req, res))) return;
    const [entries, pictures] = await Promise.all([deps.store.from(DailyPictures.dayOf(deps.now())), deps.search.load()]);
    const byId = new Map<string, JigsawSummary>(pictures.map((j) => [j.id, j]));
    res.json({ entries: entries.map((entry) => ({ entry, picture: byId.get(entry.jigsawId) ?? null })) });
  });
  router.put("/:date", async (req, res) => {
    if (!(await admin(req, res))) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const entry = { ...body, date: req.params.date } as unknown as DailyEntry;
    const picture = typeof body.jigsawId === "string" ? (await deps.search.load()).find((j) => j.id === body.jigsawId) : undefined;
    const error = DailyPictures.entryError(entry, picture, DailyPictures.dayOf(deps.now()));
    if (error) return bad(res, error);
    const kept = DailyPictures.stored(entry);
    await deps.store.put(kept);
    res.json({ entry: kept, picture });
  });
  router.delete("/:date", async (req, res) => {
    if (!(await admin(req, res))) return;
    if (!(await deps.store.remove(req.params.date))) return bad(res, "There is nothing chosen for that day.", 404);
    res.status(204).end();
  });
  return router;
}
