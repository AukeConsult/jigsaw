import { createHash } from "crypto";
import { isDeepStrictEqual } from "util";
import { FieldPath, FieldValue, Firestore, getFirestore } from "firebase-admin/firestore";
import { JIGSAW, SUMMARY_FIELDS } from "../models";

// **The summaries of the jigsaws, gathered in a few documents**, so that looking for jigsaws reads those few in place of one document for every jigsaw. They are a copy: the jigsaws are what
// counts, and the copy can be made anew from them at any time (`scripts/rebuild-summaries.mjs`). Each jigsaw has one entry, in the part its id says (`jigsaw-summaries/<part>`, the field
// `entries.<id>`: the fields of a summary as the document has them), so a change writes one entry and nothing is looked up.
//
// An entry is put right by **`refresh`**, which reads the jigsaw as it is now and writes its entry, in one transaction: called any number of times and in any order, the last one is right.
// The API calls it when it has written a jigsaw (`summarized`), so whoever saved sees it at once; **the trigger `jigsawSummary` calls it for every write of a jigsaw**, also one made by a
// script or in the console.

/** The collection of the parts. */
export const JIGSAW_SUMMARIES = "jigsaw-summaries";
/** The document that says that the parts have been made, and for what an entry holds. */
const MARK = { collection: "jigsaw-config", doc: "summaries" };
/** How many parts are made or looked at at the same time when they are rebuilt. */
const AT_ONCE = 8;

/** A document of the jigsaws or an entry: its id and what it holds (as the search reads an answer of Firestore). */
export type SummaryDocs = { docs: { id: string; data(): unknown }[] };

/** Which part a jigsaw is in, and what of it is kept there. */
export class SummaryParts {
  /**
   * How many parts there are. A document holds at most 1 MB, which is some 350 jigsaws with words in every language: this many parts is room for some 40 000. Changing it needs a rebuild.
   */
  static readonly COUNT = 128;
  /** What the parts must have been made for to be read: a field that a summary gets, or another number of parts, makes them old until they are rebuilt. */
  static readonly FORMAT = `${SummaryParts.COUNT}:${SUMMARY_FIELDS.join(",")}`;

  /** The part of a jigsaw: the same for an id every time, and the ids spread over all of them. */
  static of(id: string): string {
    return `part-${String(createHash("md5").update(id).digest().readUInt16BE(0) % SummaryParts.COUNT).padStart(3, "0")}`;
  }

  /** What is kept of a document: the fields of a summary that it has, nothing else (never what is placed on its board). */
  static entry(doc: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(SUMMARY_FIELDS.filter((field) => doc[field] !== undefined).map((field) => [field, doc[field]]));
  }

  /** Whether a write of a document changes its entry: made, deleted, or a field of the summary is another (moving pieces on its board is not). */
  static changed(before: Record<string, unknown> | undefined, after: Record<string, unknown> | undefined): boolean {
    if (!before || !after) return !!before || !!after;
    return !isDeepStrictEqual(SummaryParts.entry(before), SummaryParts.entry(after));
  }
}

/** How the parts differ from the jigsaws. */
export interface SummaryDifference {
  /** whether the parts are read by the search (they have been made for what a summary holds now) */
  inUse: boolean;
  jigsaws: number;
  missing: number;
  different: number;
  /** entries of jigsaws that are not there */
  extra: number;
}

/** Where the summaries are kept (Firestore in the app, a small fake in the tests). */
export interface SummaryStore {
  /** every entry, or null when the parts are not to be read: they have not been made, or for another kind of summary */
  read(): Promise<SummaryDocs | null>;
  /** puts the entry of one jigsaw right: as the jigsaw is now, gone when it is */
  refresh(id: string): Promise<void>;
  /** makes every part anew from the jigsaws, and marks them as made */
  rebuild(): Promise<{ jigsaws: number; parts: number }>;
  compare(): Promise<SummaryDifference>;
}

export function firestoreSummaries(database: () => Firestore = getFirestore): SummaryStore {
  const part = (name: string) => database().collection(JIGSAW_SUMMARIES).doc(name);
  const jigsaw = (id: string) => database().collection(JIGSAW).doc(id);
  const mark = () => database().collection(MARK.collection).doc(MARK.doc);
  const fields = { fieldMask: [...SUMMARY_FIELDS] as string[] };
  const entriesOf = (data: unknown) => (data as { entries?: Record<string, Record<string, unknown>> } | undefined)?.entries ?? {};
  const inUse = async () => (await mark().get()).data()?.format === SummaryParts.FORMAT;
  const readParts = async () => (await database().collection(JIGSAW_SUMMARIES).get()).docs.flatMap((d) => Object.entries(entriesOf(d.data())));

  return {
    async read() {
      // asked at the same time: one after the other, every new read would wait for two trips to the database
      const [used, entries] = await Promise.all([inUse(), readParts()]);
      return used ? { docs: entries.map(([id, entry]) => ({ id, data: () => entry })) } : null;
    },

    async refresh(id) {
      await database().runTransaction(async (tx) => {
        const [now] = await tx.getAll(jigsaw(id), fields);
        const value = now.exists ? SummaryParts.entry(now.data()!) : FieldValue.delete();
        // only this one entry is written, whole (nothing of what it had before stays in it)
        tx.set(part(SummaryParts.of(id)), { entries: { [id]: value } }, { mergeFields: [new FieldPath("entries", id)] });
      });
    },

    async rebuild() {
      const listed = new Map<string, string[]>();
      for (const d of (await database().collection(JIGSAW).select().get()).docs) {
        const name = SummaryParts.of(d.id);
        listed.set(name, [...(listed.get(name) ?? []), d.id]);
      }
      const names = [...new Set([...listed.keys(), ...(await database().collection(JIGSAW_SUMMARIES).select().get()).docs.map((d) => d.id)])];
      let jigsaws = 0;
      let parts = 0;
      // one part at a time is a transaction: it holds the part while it reads, so a save at the same moment is written after it and is not lost. The ids that are in the part are read
      // too, not only those listed above: a jigsaw added since then is there already
      const make = async (name: string) => {
        const made = await database().runTransaction(async (tx) => {
          const ids = [...new Set([...(listed.get(name) ?? []), ...Object.keys(entriesOf((await tx.get(part(name))).data()))])];
          const found = ids.length ? await tx.getAll(...ids.map(jigsaw), fields) : [];
          const entries = Object.fromEntries(found.filter((d) => d.exists && SummaryParts.of(d.id) === name).map((d) => [d.id, SummaryParts.entry(d.data()!)]));
          const count = Object.keys(entries).length;
          if (count) tx.set(part(name), { entries });
          else tx.delete(part(name));
          return count;
        });
        jigsaws += made;
        parts += made ? 1 : 0;
      };
      for (let i = 0; i < names.length; i += AT_ONCE) await Promise.all(names.slice(i, i + AT_ONCE).map(make));
      await mark().set({ format: SummaryParts.FORMAT });
      return { jigsaws, parts };
    },

    async compare() {
      const [snapshot, kept, used] = await Promise.all([database().collection(JIGSAW).select(...SUMMARY_FIELDS).get(), readParts(), inUse()]);
      const entries = new Map(kept);
      let missing = 0;
      let different = 0;
      for (const d of snapshot.docs) {
        const entry = entries.get(d.id);
        if (!entry) missing++;
        else if (!isDeepStrictEqual(entry, SummaryParts.entry(d.data()))) different++;
        entries.delete(d.id);
      }
      return { inUse: used, jigsaws: snapshot.size, missing, different, extra: entries.size };
    },
  };
}

/** A write of a jigsaw as the trigger is told of it. */
export interface JigsawWrite {
  params: { id: string };
  data?: { before: { data(): Record<string, unknown> | undefined }; after: { data(): Record<string, unknown> | undefined } };
}

/** What the trigger does: the entry is put right when the write changes it. A failure is thrown, so that the trigger is run again. */
export const summaryTrigger = (store: Pick<SummaryStore, "refresh">) => async (event: JigsawWrite): Promise<void> => {
  if (SummaryParts.changed(event.data?.before.data(), event.data?.after.data())) await store.refresh(event.params.id);
};
