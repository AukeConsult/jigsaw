import { getFirestore } from "firebase-admin/firestore";
import express from "express";
import { DocumentStore, documentStore, findById } from "./document-store";
import { JIGSAW_HEAD_FIELDS, JigsawSettings, JigsawInput, JigsawSpec, JigsawVisibilities, Translations } from "../models";
import { apiRouter, askerOf, bad } from "./http";

/** Where the jigsaws are kept (Firestore in the app, a memory store in the tests). */
export type JigsawStore = DocumentStore<JigsawInput, JigsawSpec> & {
  /** these jigsaws, in one question, without what is placed on their boards (the ones that are not there are left out; a fake store may leave it out: each is asked for then) */
  byIds?(ids: readonly string[]): Promise<JigsawSpec[]>;
  /** how many jigsaws an account owns, however old (a fake store may leave it out: its list is counted then) */
  countOwned?(ownerUid: string): Promise<number>;
  /** how many of them are not public (private or hidden; a fake store may leave it out) */
  countNotPublic?(ownerUid: string): Promise<number>;
  /** the ids of the ones in the category Recommended (a fake store may leave it out) */
  recommendedOf?(ownerUid: string): Promise<string[]>;
  /** puts the translations of its words on a picture, and nothing else of it (a fake store may leave it out) */
  setTranslations?(id: string, translations: Translations): Promise<void>;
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
    setTranslations: async (id, translations) => void (await getFirestore().collection(collection).doc(id).update({ translations })),
    // one equality on one field, counted by Firestore: no composite index, and no document is read
    countOwned: async (ownerUid) => (await getFirestore().collection(collection).where("ownerUid", "==", ownerUid).count().get()).data().count,
    // (only who sees each is read, and counted here: no composite index)
    countNotPublic: async (ownerUid) => (await getFirestore().collection(collection).where("ownerUid", "==", ownerUid).select("visibility").get()).docs.filter((d) => JigsawVisibilities.restricted(d.data().visibility as string | undefined)).length,
    // (only the categories of each are read, and looked at here: no composite index)
    recommendedOf: async (ownerUid) => (await getFirestore().collection(collection).where("ownerUid", "==", ownerUid).select("categories").get()).docs.filter((d) => (d.data().categories as string[] | undefined)?.includes("recommended")).map((d) => d.id),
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
  /** the jigsaw as an answer for somebody who may see it: with the key of its pictures when it is private or hidden (it is never kept) */
  keyed: (jigsaw: JigsawSpec) => Promise<JigsawSpec>,
): express.Router {
  const router = apiRouter();

  // one jigsaw by its id (for the page of a jigsaw, a round and the forms: they do not need the whole list); a jigsaw the person may not see is not there
  router.get("/:id", async (req, res) => {
    const one = await findById(store, req.params.id);
    if (!one || !(await canSee(one, askerOf(req), req))) return bad(res, "No such jigsaw.", 404);
    res.json(await keyed(one));
  });

  router.post("/", async (req, res) => {
    const read = readInput((req.body ?? {}) as Record<string, unknown>);
    if ("error" in read) {
      bad(res, read.error);
      return;
    }
    res.status(201).json(await keyed(await store.add(read.input)));
  });

  router.put("/:id", async (req, res) => {
    const read = readInput((req.body ?? {}) as Record<string, unknown>);
    if ("error" in read) {
      bad(res, read.error);
      return;
    }
    const saved = await store.update(req.params.id, read.input);
    if (!saved) {
      bad(res, "No such jigsaw.", 404);
      return;
    }
    res.json(await keyed(saved));
  });

  router.delete("/:id", async (req, res) => {
    if (!(await store.remove(req.params.id))) {
      bad(res, "No such jigsaw.", 404);
      return;
    }
    res.status(204).end();
  });

  return router;
}
