import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { beforeAll, describe, expect, it } from "vitest";
import { JIGSAW_SUMMARIES, SummaryParts, firestoreSummaries } from "../src/jigsaw/summaries";
import { JIGSAW } from "../src/models";

// The summaries on the real Firestore emulator (npm run test:emulator).
describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("the summaries on the Firestore emulator", () => {
  const db = () => getFirestore();
  const jigsaw = (id: string) => db().collection(JIGSAW).doc(id);
  const summaries = firestoreSummaries();
  const doc = (name: string) => ({ name, ownerUid: "u1", width: 800, height: 600, gridSize: 50, createdAt: 1 });
  const read = async () => Object.fromEntries(((await summaries.read())?.docs ?? []).map((d) => [d.id, d.data() as Record<string, unknown>]));
  /** two ids of one part, so that writing one is seen to leave the other */
  const [first, second] = (() => {
    const ids = Array.from({ length: 2000 }, (_, i) => `summary-${i}`);
    return ids.filter((id) => SummaryParts.of(id) === SummaryParts.of(ids[0])).slice(0, 2);
  })();

  beforeAll(async () => {
    if (!getApps().length) initializeApp({ projectId: "demo-canvas-test", storageBucket: "demo-canvas-test.appspot.com" });
    for (const collection of [JIGSAW, JIGSAW_SUMMARIES, "jigsaw-config"]) for (const d of (await db().collection(collection).get()).docs) await d.ref.delete();
  });

  it("is not read before it has been made, and is complete once it is", async () => {
    await jigsaw(first).set({ ...doc("One"), placed: [{ x: 1 }] });
    await jigsaw(second).set(doc("Two"));
    await summaries.refresh(first); // a write before the first rebuild is kept, but nothing reads it yet
    expect(await summaries.read()).toBeNull();
    expect(await summaries.compare()).toEqual({ inUse: false, jigsaws: 2, missing: 1, different: 0, extra: 0 });
    expect(await summaries.rebuild()).toEqual({ jigsaws: 2, parts: 1 });
    expect(await read()).toEqual({ [first]: doc("One"), [second]: doc("Two") });
  });

  it("writes one entry whole, and leaves the others of its part", async () => {
    await jigsaw(first).set({ ...doc("One"), description: "old" });
    await summaries.refresh(first);
    await jigsaw(first).set(doc("One again"));
    await summaries.refresh(first);
    expect(await read()).toEqual({ [first]: doc("One again"), [second]: doc("Two") });
  });

  it("takes the entry of a deleted jigsaw away", async () => {
    await jigsaw(second).delete();
    await summaries.refresh(second);
    expect(Object.keys(await read())).toEqual([first]);
  });

  it("says what differs from the jigsaws, and a rebuild puts it right", async () => {
    await jigsaw(first).set(doc("Changed behind its back"));
    await jigsaw("summary-new").set(doc("New behind its back"));
    await jigsaw(second).set(doc("Two"));
    await summaries.refresh(second);
    await jigsaw(second).delete();
    expect(await summaries.compare()).toEqual({ inUse: true, jigsaws: 2, missing: 1, different: 1, extra: 1 });
    expect((await summaries.rebuild()).jigsaws).toBe(2);
    expect(await summaries.compare()).toEqual({ inUse: true, jigsaws: 2, missing: 0, different: 0, extra: 0 });
  });

  it("loses nothing that is saved while it is rebuilt", async () => {
    const ids = Array.from({ length: 60 }, (_, i) => `busy-${i}`);
    await Promise.all(ids.map((id) => jigsaw(id).set(doc("before"))));
    await summaries.rebuild();
    await Promise.all([
      summaries.rebuild(),
      ...ids.map(async (id, i) => {
        if (i % 3 === 0) await jigsaw(id).delete();
        else await jigsaw(id).set(doc("after"));
        await summaries.refresh(id);
      }),
      (async () => {
        await jigsaw("busy-new").set(doc("after"));
        await summaries.refresh("busy-new");
      })(),
    ]);
    expect(await summaries.compare()).toMatchObject({ missing: 0, different: 0, extra: 0 });
  });
});
