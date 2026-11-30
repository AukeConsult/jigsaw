import request from "supertest";
import { describe, expect, it } from "vitest";
import { CollectionLike, documentStore } from "../src/common/document-store";
import type { JigsawStore } from "../src/common/jigsaw-list";
import { createJigsawApp } from "../src/jigsaw/app";
import { JigsawIndex, JigsawInput, JigsawSettings, JigsawSpec } from "../src/models";
import { TEST_KEY_SECRET, memoryImages, memoryPieces, memoryPlays, memoryUsers, noTiles } from "./memory-plays";

// An account without a name that gets one: its jigsaws say the name, and NOTHING ELSE of them is touched. The store here is the real document store (a save of the whole replaces the document)
// and the search gives summaries only, as the real one does.

/** the stored documents, in a collection that works like the part of Firestore the store uses */
function storedJigsaws() {
  const docs = new Map<string, Record<string, unknown>>();
  const collection: CollectionLike = {
    orderBy: () => ({ limit: () => ({ get: async () => ({ docs: [...docs].map(([id, data]) => ({ id, data: () => data })) }) }) }),
    doc: (id) => ({
      get: async () => ({ exists: docs.has(id), data: () => docs.get(id) }),
      set: async (data) => void docs.set(id, { ...data } as Record<string, unknown>),
      update: async (fields) => void docs.set(id, { ...docs.get(id), ...fields }),
      delete: async () => void docs.delete(id),
    }),
    add: async (data) => {
      const id = `j${docs.size + 1}`;
      docs.set(id, { ...(data as Record<string, unknown>) });
      return { id };
    },
  };
  const store: JigsawStore = documentStore<JigsawInput, JigsawSpec>(() => collection, 100, (id, doc) => JigsawSettings.fromStored(id, doc as Partial<JigsawSpec>));
  return { docs, store };
}

function setup() {
  const { docs, store } = storedJigsaws();
  const ofOwner = async (owner: string, limit: number) => [...docs].filter(([, d]) => d.ownerUid === owner).slice(0, limit).map(([id, d]) => JigsawIndex.summaryOf(id, d));
  const app = createJigsawApp({
    users: memoryUsers(),
    logons: { verifier: { verify: async () => { throw new Error("no sign-in"); } }, directory: { gone: async () => [] } },
    guests: { get: async () => null, unusedSince: async () => [], remove: async () => {} },
    jigsaw: store,
    jigsawSearch: { load: async () => [], ofOwner, forget() {} },
    jigsawPieces: memoryPieces(),
    plays: memoryPlays(),
    jigsawImages: memoryImages(),
    favorites: { list: async () => [], add: async () => {}, remove: async () => {}, removeAllOf: async () => {} },
    viewKeySecret: TEST_KEY_SECRET,
    ...noTiles(),
  });
  const visitor = async () => (await request(app).post("/jigsaw/api/jigsaw-users/anonymous").send({ language: "en" }).expect(201)).body.id as string;
  const name = (id: string) => request(app).put(`/jigsaw/api/jigsaw-users/${id}`).set("X-Jigsaw-User", id).send({ username: "kari", name: "Kari" });
  return { docs, visitor, name };
}

const shared = { description: "At the lake", language: "en", visibility: "owner", pictureName: "lake.jpg", pictureAt: 7, categories: ["nature"], frameWidth: 6, lineWidth: 2, lineColor: "#ff0000", backColor: "#00ff00", createdAt: 5 };
const picture = { ...shared, name: "Lake", kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [] };
const ready = { ...shared, name: "Ready", width: 200, height: 150, gridSize: 50, gridVisible: true, placed: [], storeWidth: 100, snapPercent: 10, timed: false, cutShape: "wave" };

describe("an account without a name that gets one", () => {
  it.each([["a picture", picture], ["a ready jigsaw", ready]])("writes only the author of %s", async (_, jigsaw) => {
    const { docs, visitor, name } = setup();
    const id = await visitor();
    docs.set("mine", { ...jigsaw, ownerUid: id });
    docs.set("others", { ...jigsaw, ownerUid: "somebody", author: "Somebody" });
    await name(id).expect(200);
    expect(docs.get("mine")).toEqual({ ...jigsaw, ownerUid: id, author: "Kari" });
    expect(docs.get("others")).toEqual({ ...jigsaw, ownerUid: "somebody", author: "Somebody" });
  });

  it("writes it on all of them, also when there are many", async () => {
    const { docs, visitor, name } = setup();
    const id = await visitor();
    for (let i = 0; i < 60; i++) docs.set(`mine-${i}`, { ...picture, ownerUid: id });
    await name(id).expect(200);
    expect([...docs.values()].filter((d) => d.author !== "Kari")).toEqual([]);
  });
});
