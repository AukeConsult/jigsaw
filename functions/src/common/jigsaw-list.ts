import { getFirestore } from "firebase-admin/firestore";
import express from "express";
import { DocumentStore, documentStore, findById } from "./document-store";
import { JIGSAW_HEAD_FIELDS, JigsawSettings, JigsawInput, JigsawSpec, JigsawVisibilities } from "../models";
import { apiRouter, askerOf, bad } from "./http";
import { REASONS } from "../models/shared/reasons";

/** Where the jigsaws are kept (Firestore in the app, a memory store in the tests). */
export type JigsawStore = DocumentStore<JigsawInput, JigsawSpec> & {
  /** these jigsaws, in one question, without what is placed on their boards (the ones that are not there are left out; a fake store may leave it out: each is asked for then) */
  byIds?(ids: readonly string[]): Promise<JigsawSpec[]>;
  /** how many jigsaws an account owns, however old (a fake store may leave it out: its list is counted then) */
  countOwned?(ownerUid: string): Promise<number>;
  /** how many of them are not public (private or hidden; a fake store may leave it out) */
  countNotPublic?(ownerUid: string): Promise<number>;
};

/** The jigsaws in a Firestore collection (`jigsaw`): the newest 100; a jigsaw that an older version saved is read as the model says (see `JigsawSettings.fromStored`). */
export function firestoreJigsawStore(collection: string): JigsawStore {
  const read = (id: string, doc: unknown) => JigsawSettings.fromStored(id, (doc ?? {}) as Partial<JigsawSpec>);
  const store = documentStore<JigsawInput, JigsawSpec>(() => getFirestore().collection(collection), 100, read, {
    async peek(id, fields) {
      const ref = getFirestore().collection(collection).doc(id);
      return (await getFirestore().getAll(ref, { fieldMask: [...fields] }))[0];
    },
  });
  return {
    ...store,
    // everything but the objects placed on the board (`placed`), which can be most of a document
    async byIds(ids) {
      if (!ids.length) return [];
      const found = await getFirestore().getAll(...ids.map((id) => getFirestore().collection(collection).doc(id)), { fieldMask: [...JIGSAW_HEAD_FIELDS] });
      return found.filter((d) => d.exists).map((d) => read(d.id, d.data()));
    },
    // one equality on one field, counted by Firestore: no composite index, and no document is read
    countOwned: async (ownerUid) => (await getFirestore().collection(collection).where("ownerUid", "==", ownerUid).count().get()).data().count,
    // (only who sees each is read, and counted here: no composite index)
    countNotPublic: async (ownerUid) => (await getFirestore().collection(collection).where("ownerUid", "==", ownerUid).select("visibility").get()).docs.filter((d) => !JigsawVisibilities.onFrontPage(d.data().visibility as string | undefined)).length,
  };
}

/**
 * The store, **with what is kept beside each jigsaw put right after every write** (`refresh`: its summary, `jigsaw/summaries.ts`), before the write is answered. A refresh that fails does not
 * fail the write: the jigsaw is saved, and the trigger puts the summary right.
 */
export function summarized(store: JigsawStore, refresh: (id: string) => Promise<void>): JigsawStore {
  const after = async (id: string) => {
    try {
      await refresh(id);
    } catch (err) {
      console.error(`The summary of the jigsaw ${id} was not written; the trigger does it`, err);
    }
  };
  const { patch } = store;
  return {
    ...store,
    async add(input) {
      const made = await store.add(input);
      await after(made.id);
      return made;
    },
    async update(id, input) {
      const saved = await store.update(id, input);
      if (saved) await after(id);
      return saved;
    },
    ...(patch
      ? {
          async patch(id, write) {
            const written = await patch(id, write);
            if (written) await after(id);
            return written;
          },
        }
      : {}),
    async remove(id) {
      const removed = await store.remove(id);
      if (removed) await after(id);
      return removed;
    },
  };
}

/** The checked jigsaw of a request body, as it is stored (only the known fields), or the reason it is not allowed. */
function readInput(body: Record<string, unknown>): { input: JigsawInput } | { error: string } {
  const settings = new JigsawSettings(body);
  const error = settings.error();
  return error ? { error } : { input: settings.stored() };
}

/** The routes of the jigsaws (mounted at `/jigsaw`; looking for them is `jigsaw-search.ts`). GET /:id: one of them. POST: save a new one. PUT /:id: change a saved one (the page autosaves with these). DELETE /:id: delete one. */
export function jigsawListRouter(
  store: JigsawStore,
  /** whether the person may see this one jigsaw (the request may carry the key of a link that opens it) */
  canSee: (jigsaw: JigsawSpec, me: string | undefined, req?: express.Request) => Promise<boolean>,
  /** the jigsaw as an answer for somebody who may see it: without what is not for them */
  told: (jigsaw: JigsawSpec, me: string | undefined) => Promise<JigsawSpec>,
): express.Router {
  const router = apiRouter();

  // one jigsaw by its id (for the page of a jigsaw, a round and the forms: they do not need the whole list); a jigsaw the person may not see is not there
  router.get("/:id", async (req, res) => {
    const one = await findById(store, req.params.id);
    if (!one || !(await canSee(one, askerOf(req), req))) return bad(res, REASONS.noJigsaw, 404);
    res.json(await told(one, askerOf(req)));
  });

  router.post("/", async (req, res) => {
    const read = readInput((req.body ?? {}) as Record<string, unknown>);
    if ("error" in read) {
      bad(res, read.error);
      return;
    }
    res.status(201).json(await told(await store.add(read.input), askerOf(req)));
  });

  router.put("/:id", async (req, res) => {
    const read = readInput((req.body ?? {}) as Record<string, unknown>);
    if ("error" in read) {
      bad(res, read.error);
      return;
    }
    const saved = await store.update(req.params.id, read.input);
    if (!saved) {
      bad(res, REASONS.noJigsaw, 404);
      return;
    }
    res.json(await told(saved, askerOf(req)));
  });

  router.delete("/:id", async (req, res) => {
    if (!(await store.remove(req.params.id))) {
      bad(res, REASONS.noJigsaw, 404);
      return;
    }
    res.status(204).end();
  });

  return router;
}
