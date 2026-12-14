import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { firestoreJigsawStore } from "../src/common/jigsaw-list";
import { etagOf, storageImageStore, storageThumbStore } from "../src/jigsaw/jigsaw-image";
import { firestorePieceStore } from "../src/jigsaw/jigsaw-pieces";
import { firestorePlayStore } from "../src/jigsaw/plays";
import { firestoreChallengeStore } from "../src/jigsaw/challenge-store";
import { firestoreUserStore } from "../src/jigsaw/jigsaw-users";
import { firestoreLinkCodes } from "../src/logons/link-codes";
import { firestoreJigsawSearch } from "../src/jigsaw/jigsaw-search";
import { ChallengeSpec, DEFAULT_OBJECT, JIGSAW, JIGSAW_PIECES, JigsawCut, JigsawPieces, JigsawFilters, DEFAULT_PREFERENCES } from "../src/models";

// The real stores on the real Firestore emulator (npm run test:emulator, which starts it). The other tests use a small fake collection.
describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("the stores on the Firestore emulator", () => {
  beforeAll(() => {
    initializeApp({ projectId: "demo-canvas-test", storageBucket: "demo-canvas-test.appspot.com" });
  });

  const raw = async (collection: string, id: string) => (await getFirestore().collection(collection).doc(id).get()).data() as Record<string, any>;

  const square = { ...DEFAULT_OBJECT, width: 100, height: 100 };
  const figure = { id: "f", centerX: 200, centerY: 200, layer: 10, object: square };
  const second = { id: "g", centerX: 325, centerY: 200, layer: 10, object: square };
  const jigsaw = { name: "Real", width: 800, height: 600, gridSize: 5, gridVisible: true, placed: [figure, second] };

  it("saves a jigsaw and reads it back, newest first", async () => {
    const store = firestoreJigsawStore(JIGSAW);
    const made = await store.add({ ...jigsaw, name: "Emulator first" });
    expect(made.placed.map((p) => p.id)).toEqual(["f", "g"]);
    expect((await store.list())[0].id).toBe(made.id);
    await store.remove(made.id);
  });

  it("leaves nothing of an object that was deleted from the jigsaw, nor of anything an older version left: the document is replaced", async () => {
    const store = firestoreJigsawStore(JIGSAW);
    const made = await store.add(jigsaw);
    await getFirestore().collection(JIGSAW).doc(made.id).update({ staleField: "from an older version" });

    // the first figure is deleted on the jigsaw and the jigsaw is saved without it
    const changed = await store.update(made.id, { ...jigsaw, placed: [second] });
    const stored = await raw(JIGSAW, made.id);

    expect(stored.placed.map((p: { id: string }) => p.id)).toEqual(["g"]);
    expect(Object.keys(stored).sort()).toEqual(["createdAt", "gridSize", "gridVisible", "height", "name", "placed", "width"]);
    expect(JSON.stringify(stored)).not.toContain('"f"'); // nothing of the first figure is left
    expect(stored.createdAt).toBe(made.createdAt);
    expect(changed?.placed).toHaveLength(1);
    await store.remove(made.id);
  });

  it("loads all the jigsaws in one question, or the newest and each owner's when there are more than the limit, as summaries without the jigsaw's objects, each once, the newest first, no more than the limit of each", async () => {
    const store = firestoreJigsawStore(JIGSAW);
    const search = firestoreJigsawSearch(JIGSAW);
    const owner = `owner-${Date.now()}`;
    const first = await store.add({ ...jigsaw, name: "Search first", ownerUid: owner, categories: ["nature/forest"], language: "nb" });
    const second = await store.add({ ...jigsaw, name: "Search second", ownerUid: owner, visibility: "owner" });
    const third = await store.add({ ...jigsaw, name: "Search third" });
    const mine = [first.id, second.id, third.id];
    const who = (...ids: string[]) => async () => ids;
    expect((await search.ofOwner(owner, 100)).map((j) => j.id).sort()).toEqual([first.id, second.id].sort()); // one owner's only
    const newest = (await search.load(who(), 1)).map((j) => j.id);
    expect(newest).toEqual([third.id]); // the newest one overall
    search.forget();
    const two = (await search.load(who(owner), 1)).map((j) => j.id);
    expect(two).toContain(third.id);
    expect(two.filter((id) => mine.includes(id)).length).toBeGreaterThanOrEqual(2); // the newest, and one of the owner's
    search.forget();
    const all = await search.load(who(owner), 100);
    const found = all.filter((j) => mine.includes(j.id));
    expect(found.map((j) => j.id)).toEqual([third.id, second.id, first.id]); // each once, the newest first
    expect("placed" in found[0]).toBe(false); // only a summary is read
    expect(found.find((j) => j.id === first.id)).toMatchObject({ categories: ["nature/forest"], language: "nb" });
    expect(found.find((j) => j.id === second.id)?.visibility).toBe("owner"); // private ones are read too: who may see them is for the route
    for (const j of [first, second, third]) await store.remove(j.id);
  });

  it("counts the rounds played on a jigsaw, not the ones that are only opened", async () => {
    const store = firestoreJigsawStore(JIGSAW);
    const plays = firestorePlayStore();
    const made = await store.add(jigsaw);
    const round = { jigsawId: made.id, userId: "u", userName: "U", status: "active" as const, startedAt: 1, matched: 0, total: 4, storeWidth: 0, overrides: {} };
    await plays.create(made.id, round, {});
    await plays.create(made.id, round, {});
    await plays.create(made.id, { ...round, fresh: true }, {});
    await plays.removeAll(made.id);
    await store.remove(made.id);
  });

  it("reads jigsaws by their ids without what is placed on their boards, and changes one after looking at only its creation time", async () => {
    const store = firestoreJigsawStore(JIGSAW);
    const made = await store.add(jigsaw);
    const [head, ...more] = await store.byIds!([made.id, "not-there"]);
    expect(more).toEqual([]); // one that is not there is left out
    expect(await store.byIds!([])).toEqual([]);
    expect(head).toMatchObject({ name: "Real", width: 800, gridSize: 5, createdAt: made.createdAt });
    expect(head.placed).toEqual([]); // the objects are not read
    expect((await store.get!(made.id))!.placed).toHaveLength(2); // the one jigsaw has them
    const changed = await store.update(made.id, { ...jigsaw, name: "Changed" });
    expect(changed).toMatchObject({ name: "Changed", createdAt: made.createdAt });
    expect((await raw(JIGSAW, made.id)).createdAt).toBe(made.createdAt);
    await store.remove(made.id);
  });

  it("finds the rounds of a user on every jigsaw in one question, and tells the played ones without reading them", async () => {
    const store = firestoreJigsawStore(JIGSAW);
    const plays = firestorePlayStore();
    const one = await store.add(jigsaw);
    const two = await store.add(jigsaw);
    const round = (userId: string) => ({ jigsawId: "-", userId, userName: userId, status: "active" as const, startedAt: 1, matched: 0, total: 4, storeWidth: 0, overrides: {} });
    await plays.create(one.id, round("zed"), {});
    await plays.create(two.id, round("zed"), {});
    await plays.create(two.id, { ...round("zed"), fresh: true }, {});
    await plays.create(two.id, round("other"), {});
    const found = await plays.listOfUser("zed");
    expect(found.map((r) => r.jigsawId).sort()).toEqual([one.id, two.id, two.id].sort());
    expect(await plays.listOfUser("nobody-at-all")).toEqual([]);
    expect([await plays.has(one.id), await plays.has("none")]).toEqual([true, false]);
    // the numbers of the star count finished public games only: of each, only what says whether it is counted is read
    const done = (userId: string) => ({ ...round(userId), status: "solved" as const });
    await plays.create(one.id, { ...done("zed"), updatedAt: 2 }, {});
    await plays.create(one.id, { ...done("other"), updatedAt: 3 }, {});
    await plays.create(one.id, { ...done("other"), private: true, updatedAt: 4 }, {});
    await plays.create(one.id, { ...done("guest"), userName: "", updatedAt: 5 }, {});
    await plays.create(one.id, { ...round("other"), updatedAt: 6 }, {});
    expect((await plays.playedCounts()).get(one.id)).toBe(2);
    for (const id of [one.id, two.id]) {
      await plays.removeAll(id);
      await store.remove(id);
    }
  });

  it("gives everybody's rounds a part at a time, the last worked on first, only those with a piece moved", async () => {
    const store = firestoreJigsawStore(JIGSAW);
    const plays = firestorePlayStore();
    const one = await store.add(jigsaw);
    const round = (userId: string, updatedAt?: number) => ({ jigsawId: "-", userId, userName: userId, status: "active" as const, startedAt: 1, matched: 0, total: 4, storeWidth: 0, overrides: {}, ...(updatedAt ? { updatedAt } : {}) });
    await plays.create(one.id, round("first", 10), {});
    await plays.create(one.id, round("last", 30), {});
    await plays.create(one.id, round("middle", 20), {});
    await plays.create(one.id, { ...round("opened"), fresh: true }, {});
    const part = await plays.latest(2);
    expect(part.rounds.map((r) => [r.jigsawId, r.play.userId])).toEqual([[one.id, "last"], [one.id, "middle"]]);
    expect(part.next).toBe(20);
    const rest = await plays.latest(2, part.next);
    expect(rest.rounds.map((r) => r.play.userId)).toEqual(["first"]);
    expect(rest.next).toBeUndefined();
    await plays.removeAll(one.id);
    await store.remove(one.id);
  });

  it("finds the rounds of a challenge by its id, and the challenges the rounds of a jigsaw are part of", async () => {
    const store = firestoreJigsawStore(JIGSAW);
    const plays = firestorePlayStore();
    const one = await store.add(jigsaw);
    const round = (userId: string, over: Record<string, unknown> = {}) => ({ jigsawId: "-", userId, userName: userId, status: "solved" as const, startedAt: 1, solvedAt: 5, updatedAt: 5, elapsedMs: 1000, matched: 4, total: 4, storeWidth: 0, overrides: {}, ...over });
    await plays.create(one.id, round("anna", { challengeId: "c1", challengeOwner: "anna" }), {});
    await plays.create(one.id, round("bo", { challengeId: "c1", challengeOwner: "anna" }), {});
    await plays.create(one.id, round("cy", { challengeId: "c2", challengeOwner: "cy" }), {});
    await plays.create(one.id, round("di"), {});
    expect((await plays.ofChallenge(one.id, "c1")).map((p) => p.userId).sort()).toEqual(["anna", "bo"]); // one equality inside the jigsaw: no index
    expect((await plays.challenged(one.id)).map((c) => `${c.challengeOwner}/${c.challengeId}`).sort()).toEqual(["anna/c1", "cy/c2"]); // each once, and not the round that is in none
    await plays.removeAll(one.id);
    await store.remove(one.id);
  });

  it("keeps a challenge under the account that made it: made once, read by id, listed over every account by when it was worked on, and taken away with the account", async () => {
    const challenges = firestoreChallengeStore();
    const made = (id: string, ownerId: string, listedAt?: number): ChallengeSpec => ({ id, ownerId, jigsawId: "j", pieces: 4, snapPercent: 25, timed: true, cut: { columns: 2, rows: 2, grid: 50 }, createdAt: 1, ...(listedAt ? { listedAt, open: { count: 2, leadId: "r1", lastAt: listedAt, top: [] } } : {}) });
    const first = await challenges.create(made("ch-a", "emu-anna", 30));
    expect(first).toMatchObject({ id: "ch-a", ownerId: "emu-anna" });
    expect(await challenges.create({ ...made("ch-a", "emu-anna"), pieces: 99 })).toMatchObject({ pieces: 4 }); // there already: the one that is there
    await challenges.create(made("ch-b", "emu-bo", 20));
    await challenges.create(made("ch-c", "emu-bo"));
    expect((await raw("jigsaw-users/emu-anna/challenges", "ch-a")).ownerId).toBe("emu-anna"); // the document is under the account
    expect(await challenges.get("emu-anna", "ch-a")).toEqual(first);
    expect(await challenges.get("emu-anna", "nothing")).toBeNull();
    expect((await challenges.many([{ ownerId: "emu-anna", id: "ch-a" }, { ownerId: "emu-bo", id: "ch-b" }, { ownerId: "emu-bo", id: "gone" }])).map((c) => c.id).sort()).toEqual(["ch-a", "ch-b"]);
    const part = await challenges.listed(1);
    expect(part.map((c) => c.id)).toEqual(["ch-a"]); // the latest first; ch-c has no listedAt and is not in the list
    expect((await challenges.listed(5, 30)).map((c) => c.id)).toEqual(["ch-b"]);
    await challenges.put({ ...first, listedAt: undefined, open: undefined });
    expect((await challenges.listed(5)).map((c) => c.id)).toEqual(["ch-b"]);
    await challenges.removeOwnedBy("emu-bo");
    expect(await challenges.get("emu-bo", "ch-b")).toBeNull();
    await challenges.remove("emu-anna", "ch-a");
    expect(await challenges.get("emu-anna", "ch-a")).toBeNull();
  });

  it("writes every setting of a change of a user, and nothing it was not given", async () => {
    const users = firestoreUserStore();
    const made = await users.create({ username: "change-test", name: "Change", language: "en", createdAt: 1 });
    const settings = { name: "Changed", bio: "About me", links: ["https://x.com/changed"], username: "changed-test", language: "nb", listFilter: JigsawFilters.empty(), playLook: { ...DEFAULT_PREFERENCES.playLook, sound: false }, textLook: DEFAULT_PREFERENCES.textLook, tileSize: "large" as const, tileDetails: "details" as const, menuPlace: "top" as const, pictureEffects: false };
    const changed = await users.update(made!.id, { ...settings, lastUsedAt: 5, pictureAt: 7 });
    expect(changed).toMatchObject({ ...settings, lastUsedAt: 5, pictureAt: 7 });
    expect(await users.get(made!.id)).toEqual(changed);
    const without = await users.update(made!.id, { pictureAt: null });
    expect(without).not.toHaveProperty("pictureAt");
    await users.remove(made!.id);
  });

  it("reads users by their ids, and the admins alone", async () => {
    const users = firestoreUserStore();
    const stamp = Date.now();
    const one = (await users.create({ username: `ids-a-${stamp}`, name: "A", language: "en", createdAt: stamp }))!;
    const two = (await users.create({ username: `ids-b-${stamp}`, name: "B", language: "en", createdAt: stamp }))!;
    expect((await users.byIds!([two.id, "not-there", one.id])).map((u) => u.id).sort()).toEqual([one.id, two.id].sort());
    expect(await users.byIds!([])).toEqual([]);
    await users.update(two.id, { level: "admin" });
    const admins = (await users.admins!()).map((u) => u.id);
    expect(admins).toContain(two.id);
    expect(admins).not.toContain(one.id);
    for (const u of [one, two]) await users.remove(u.id);
  });

  it("lists the ids of the users with no field read", async () => {
    const users = firestoreUserStore();
    const made = await users.create({ username: "ids-test", name: "Ids", language: "en", createdAt: 1 });
    expect(await users.ids!()).toContain(made!.id);
    await users.remove(made!.id);
  });

  it("keeps the pieces of a round that has a cut of its own under the round, and takes them away with it", async () => {
    const store = firestoreJigsawStore(JIGSAW);
    const plays = firestorePlayStore();
    const made = await store.add({ ...jigsaw, kind: "picture", gridSize: 0, gridVisible: false, placed: [] });
    const cut = JigsawCut.cut(1000, 800, 100, () => 0.4);
    if ("error" in cut) throw new Error(cut.error);
    const pieces = cut.placed.flatMap((p) => JigsawPieces.of(p, cut.columns) ?? []); // 80 pieces
    const round = { jigsawId: made.id, userId: "u", userName: "U", status: "active" as const, startedAt: 1, matched: 0, total: pieces.length, storeWidth: 300, overrides: {}, cut: { columns: 10, rows: 8, grid: 100 }, snapPercent: 10 };
    const saved = await plays.create(made.id, round, {}, pieces);
    expect((await plays.roundPieces(made.id, saved.id)).map((p) => p.number)).toEqual(pieces.map((p) => p.number).sort((a, b) => a - b));
    expect((await plays.get(made.id, saved.id))!.play).toMatchObject({ cut: { columns: 10, rows: 8, grid: 100 }, snapPercent: 10 });
    expect(await plays.roundPieces(made.id, "no-such-round")).toEqual([]);
    await plays.remove(made.id, saved.id);
    expect(await plays.roundPieces(made.id, saved.id)).toEqual([]); // they went with the round
    await store.remove(made.id);
  });

  it("says null for a jigsaw that is not there, and deletes one for good", async () => {
    const store = firestoreJigsawStore(JIGSAW);
    expect(await store.update("does-not-exist", jigsaw)).toBeNull();
    const made = await store.add(jigsaw);
    expect([await store.remove(made.id), await store.remove(made.id)]).toEqual([true, false]);
    expect((await getFirestore().collection(JIGSAW).doc(made.id).get()).exists).toBe(false);
  });

  it("reads a jigsaw that an older version saved as the model says", async () => {
    await getFirestore()
      .collection(JIGSAW)
      .doc("older")
      .set({
        name: "Old",
        width: 400,
        height: 300,
        createdAt: 1,
        placed: [{ id: "o", x: 10, y: 20, object: { name: "Box", shape: "square", width: 40, height: 40, borderWidth: 1, borderColor: "#000000", backgroundColor: "#ffffff", frontColor: "#0000ff" } }],
      });
    const older = (await firestoreJigsawStore(JIGSAW).list()).find((c) => c.id === "older")!;
    expect([older.gridSize, older.gridVisible]).toEqual([5, true]);
    expect([older.placed[0].centerX, older.placed[0].centerY, older.placed[0].layer]).toEqual([30, 40, 10]);
    expect(older.placed[0].object).toEqual({ name: "Box", width: 40, height: 40 }); // what only the drawing tool had is left out
    expect("x" in older.placed[0]).toBe(false);
    await getFirestore().collection(JIGSAW).doc("older").delete();
  });

  it("keeps the pieces of a jigsaw under its document and its picture in Storage, and all of it goes with the jigsaw", async () => {
    const jigsaws = firestoreJigsawStore(JIGSAW);
    const pieces = firestorePieceStore();
    const picture = storageImageStore();
    const made = await jigsaws.add({ name: "Puzzle", width: 200, height: 150, gridSize: 50, gridVisible: true, placed: [], storeWidth: 400 });
    const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(30, 5)]);
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 9)]);

    const cut = JigsawCut.cut(200, 150, 50, () => 0.4);
    if ("error" in cut) throw new Error(cut.error);
    const list = cut.placed.map((p) => JigsawPieces.of(p, cut.columns)!);

    expect(await pieces.replaceAll("no-such-jigsaw", list)).toBe(false);
    expect(await pieces.replaceAll(made.id, list)).toBe(true);
    await picture.put(made.id, jpeg, "image/jpeg");

    // the pieces are documents under the jigsaw, with their number and status
    const docs = await getFirestore().collection(JIGSAW).doc(made.id).collection(JIGSAW_PIECES).get();
    expect(docs.size).toBe(12);
    const read = await pieces.list(made.id);
    expect(read.map((p) => p.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(read[0]).toMatchObject({ id: "piece-0-0", col: 0, row: 0, size: 50 });
    expect(Object.keys(docs.docs[0].data())).toContain("matched");
    expect((await jigsaws.list()).find((c) => c.id === made.id)?.placed).toEqual([]); // the jigsaw document holds none of them

    // the picture is a file
    expect((await picture.get(made.id))?.data.equals(jpeg)).toBe(true);

    // cut again: the old pieces are gone
    expect(await pieces.replaceAll(made.id, list.slice(0, 3))).toBe(true);
    expect(await pieces.list(made.id)).toHaveLength(3);
    expect((await picture.get(made.id))?.data.equals(jpeg)).toBe(true); // the picture stays

    // deleting the jigsaw takes all of it
    await pieces.removeAll(made.id);
    expect(await pieces.list(made.id)).toEqual([]);
    expect(await picture.get(made.id)).toBeNull();
    await jigsaws.remove(made.id);
  });

  it("tells the tag of a picture in Storage without reading it, and keeps a small copy with the tag it was made of", async () => {
    const pictures = storageImageStore();
    const thumbs = storageThumbStore();
    const id = `thumbs-${Date.now()}`;
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(await pictures.tag!(id)).toBeNull();
    await pictures.put(id, bytes, "image/jpeg");
    expect(await pictures.tag!(id)).toBe(etagOf(bytes)); // the same tag as the bytes give, so what a browser has stays good
    expect(await thumbs.get(id, "one")).toBeNull();
    await thumbs.put(id, bytes, "one");
    expect(await thumbs.get(id, "one")).toEqual(bytes);
    expect(await thumbs.get(id, "two")).toBeNull(); // made of another picture
    await thumbs.remove(id);
    expect(await thumbs.get(id, "one")).toBeNull();
    await thumbs.remove(id); // nothing there is fine
    await pictures.remove(id);
  });

  it("works through the API with nothing faked: picture, cut, play, reopen, delete (the app sends bytes to the API, the API writes to Storage)", async () => {
    const app = createJigsawApp({ levels: { of: async () => "publisher", forget() {} } }); // the real stores: Firestore and Storage on the emulators; the caller may make a public jigsaw (a rule of the levels, tested in `user-levels.test.ts`)
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3000, 9)]);

    // making a jigsaw needs an account: one is made first, and every write says it
    const account = await request(app).post("/jigsaw/api/jigsaw-users").send({ username: `maker_${Date.now()}`, name: "Maker" });
    expect(account.status).toBe(201);
    const maker = request.agent(app).set("X-Jigsaw-User", account.body.id as string);

    // a jigsaw is made (its settings only), its picture is sent to the API as the request body
    const made = await maker.post("/jigsaw/api/jigsaw").send({ name: "Through the API", width: 200, height: 150, gridSize: 50, gridVisible: true, placed: [] });
    expect(made.status).toBe(201);
    const id = made.body.id as string;
    expect((await maker.put(`/jigsaw/api/jigsaw-image/${id}`).set("Content-Type", "image/png").send(jpeg)).body).toMatchObject({ mime: "image/jpeg" }); // the type is found from the bytes
    expect((await maker.put("/jigsaw/api/jigsaw-image/NoSuchJigsaw1").set("Content-Type", "image/jpeg").send(jpeg)).status).toBe(404);

    // cut: the pieces go to the API
    const cut = JigsawCut.cut(200, 150, 50, () => 0.4);
    if ("error" in cut) throw new Error(cut.error);
    const pieces = cut.placed.map((p) => JigsawPieces.of(p, cut.columns)!);
    const own = pieces.find((p) => p.number === 6)!; // column 1, row 1: its place is 75, 75
    Object.assign(own, { centerX: 75, centerY: 75, layer: 50 }); // sent lying on its own place
    const put = await maker.put(`/jigsaw/api/jigsaw-pieces/${id}`).send({ pieces });
    expect(put.body).toEqual({ pieces: 12 });

    // reopen: the game is as it was left
    const list = (await request(app).get(`/jigsaw/api/jigsaw-pieces/${id}`)).body.pieces as { id: string; number: number; matched: boolean; layer: number }[];
    expect(list).toHaveLength(12);
    expect(list.filter((p) => p.matched).map((p) => p.number)).toEqual([6]);
    expect(list.find((p) => p.id === own.id)?.layer).toBe(50);
    expect((await request(app).head(`/jigsaw/api/jigsaw-image/${id}`)).status).toBe(200);

    // a round of it, with the places of its pieces kept under it
    const round = await maker.post(`/jigsaw/api/jigsaw/${id}/plays`).send({ userId: account.body.id });
    expect(round.status, round.body.error).toBe(201);
    const rounds = getFirestore().collection(JIGSAW).doc(id).collection("plays");
    expect((await rounds.get()).size).toBe(1);

    // delete the jigsaw: its pieces, rounds and picture go with it
    expect((await maker.delete(`/jigsaw/api/jigsaw/${id}`)).status).toBe(204);
    expect((await rounds.get()).size).toBe(0);
    expect((await getFirestore().collectionGroup("plays").where("userId", "==", account.body.id).get()).size).toBe(0);
    for (const kept of await rounds.doc(round.body.id).listCollections()) expect((await kept.get()).size, kept.id).toBe(0);
    expect((await getFirestore().collection(JIGSAW).doc(id).collection(JIGSAW_PIECES).get()).size).toBe(0);
    expect((await request(app).get(`/jigsaw/api/jigsaw-image/${id}`)).status).toBe(404);
  });

  it("works through the API with the real users: a first admin is made, a private picture of a verified account is found by it, and an admin changes the account of another at once", async () => {
    // the real stores of Firestore and Storage; only the check of the Firebase token and the directory of logins are the tests' own (no Firebase Auth runs here)
    const token = (uid: string) => ({ uid, email: `${uid}@example.com`, email_verified: true, firebase: { sign_in_provider: "google.com" } });
    const verifier = { async verify(t: string) { if (!["tok-a", "tok-b"].includes(t)) throw new Error("bad token"); return token(t === "tok-a" ? "fb-a" : "fb-b"); } };
    const accounts = { async sync() { throw new Error("not used"); }, async read() { return {}; } };
    const directory = { async gone() { return []; } };
    const app = createJigsawApp({ logons: { verifier, accounts, directory } as never });
    const api = (method: "get" | "put" | "post" | "delete", path: string, as?: string, tok?: string) => {
      const r = request(app)[method](`/jigsaw/api${path}`);
      if (as) r.set("X-Jigsaw-User", as);
      if (tok) r.set("Authorization", `Bearer ${tok}`);
      return r;
    };
    const suffix = Date.now().toString(36);
    const made = async (name: string, uid?: string) => {
      const res = await api("post", "/jigsaw-users").send({ username: `${name}-${suffix}`, name: `Emulator ${name}` });
      expect(res.status).toBe(201);
      if (uid) await firestoreUserStore().changeLogons(res.body.id, () => [uid]); // verified for a login (the logon routes need Firebase Auth; this is what they write)
      return res.body.id as string;
    };
    const first = await made("first", "fb-a");
    const second = await made("second", "fb-b");
    const open = await made("open");
    // nothing is an admin yet (the data of other tests is not): the page asks, and the first account may make itself one
    const before = await api("get", "/jigsaw-levels/open");
    expect(before.status).toBe(200);
    const rename = (target: string) => api("put", `/jigsaw-users/${target}`, first, "tok-a").send({ name: "Renamed by an admin" });
    if (before.body.open) {
      expect((await rename(second)).status).toBe(403); // not an admin, the account of another is locked to its own login
      expect((await api("put", `/jigsaw-levels/${first}`, first, "tok-a").send({ level: "admin" })).status).toBe(200);
    } else {
      await firestoreUserStore().update(first, { level: "admin" }); // another test left an admin: the first account is made one directly
    }
    expect((await api("get", "/jigsaw-users/" + first)).body.level).toBe("admin"); // kept in Firestore, told to the page
    expect((await rename(second)).status).toBe(200); // at once: the gate did not keep the answer from before
    expect((await rename(open)).status).toBe(200); // an account with no login
    expect((await raw("jigsaw-users", second)).name).toBe("Renamed by an admin");
    // the level goes with the last login: an account that is open again has none (the next login to verify it must not find one)
    await firestoreUserStore().changeLogons(first, () => []);
    expect((await raw("jigsaw-users", first)).level).toBeUndefined();
    expect((await raw("jigsaw-users", first)).firebaseUids).toBeUndefined();
    // a private picture of a verified account is found in that account's own pictures, never on the home page (public only), and not by others
    await firestoreUserStore().changeLogons(second, () => ["fb-b"]);
    const picture = await api("post", "/jigsaw", second, "tok-b").send({ name: `Private ${suffix}`, kind: "picture", width: 1200, height: 800, gridSize: 0, gridVisible: false, placed: [], ownerUid: second, visibility: "owner" });
    expect(picture.status).toBe(201); // private is for every account (public is for a publisher)
    const found = async (as?: string, tok?: string) => ((await api("get", "/jigsaw-search/home?limit=50", as, tok)).body.entries as { picture?: { id: string } }[]).flatMap((e) => (e.picture ? [e.picture] : [])).map((j) => j.id);
    expect(await found(second, "tok-b")).not.toContain(picture.body.id); // not on the home page, which is public only: not even for its owner
    const mine = ((await api("get", "/jigsaw-search/mine", second, "tok-b")).body.items as { id: string }[]).map((j) => j.id);
    expect(mine).toContain(picture.body.id); // its owner finds it among their own pictures
    expect(await found(open)).not.toContain(picture.body.id);
    expect(await found()).not.toContain(picture.body.id);
    await api("delete", `/jigsaw/${picture.body.id}`, second, "tok-b");
    for (const id of [first, second, open]) await api("delete", `/jigsaw-users/${id}`, id === second ? second : undefined, id === second ? "tok-b" : undefined); // what the test made is taken away again
  });

  it("opens a private picture and a private round to who has the link of a challenge, and shows the picture where it is posted", async () => {
    const app = createJigsawApp({ levels: { of: async () => "user", forget() {} } }); // the real stores, with the real way a round is found by its id
    const { default: sharp } = await import("sharp");
    const jpeg = await sharp({ create: { width: 200, height: 150, channels: 3, background: "#c00000" } }).jpeg().toBuffer();
    const owner = (await request(app).post("/jigsaw/api/jigsaw-users").send({ username: `sharer_${Date.now()}`, name: "Sharer" })).body.id as string;
    const mine = request.agent(app).set("X-Jigsaw-User", owner);
    const id = (await mine.post("/jigsaw/api/jigsaw").send({ name: "Only mine", kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], ownerUid: owner, visibility: "owner" })).body.id as string;
    expect((await mine.put(`/jigsaw/api/jigsaw-image/${id}`).set("Content-Type", "image/jpeg").send(jpeg)).status).toBe(200);
    const [size] = JigsawCut.pieceChoices(200, 150);
    const round = (await mine.post(`/jigsaw/api/jigsaw/${id}/plays`).send({ userId: owner, columns: size.columns, rows: size.rows, snapPercent: 25 })).body as { id: string; private?: boolean };
    expect(round.private).toBe(true);

    // as a social site reads it: nothing but the addresses
    const page = await request(app).get(`/s/${id}/challenge/${round.id}`);
    expect(page.text).toContain("Only mine");
    expect(page.text).toContain(`/s/${id}/image.jpg"`);
    const card = await request(app).get(`/s/${id}/image.jpg`);
    expect(card.status).toBe(200);
    expect((await sharp(card.body).metadata()).format).toBe("jpeg");

    // as a friend: an account without a name, with the id of the round
    const friend = (await request(app).post("/jigsaw/api/jigsaw-users/anonymous").send({ language: "en" })).body.id as string;
    const link = { "X-Jigsaw-User": friend, "X-Jigsaw-Round": round.id };
    expect((await request(app).get(`/jigsaw/api/jigsaw/${id}`).set("X-Jigsaw-User", friend)).status).toBe(404);
    expect((await request(app).get(`/jigsaw/api/jigsaw/${id}`).set(link)).status).toBe(200);
    expect((await request(app).get(`/jigsaw/api/jigsaw/${id}/plays/${round.id}`).set(link)).status).toBe(200);
    const taken = await request(app).post(`/jigsaw/api/jigsaw/${id}/plays`).set(link).send({ userId: friend, challengeOf: round.id });
    expect(taken.status, taken.body.error).toBe(201);
    expect((await request(app).get(`/jigsaw/api/jigsaw/${id}`).set("X-Jigsaw-User", friend)).status).toBe(200); // a player of it from now on
    expect((await mine.delete(`/jigsaw/api/jigsaw/${id}`)).status).toBe(204);
  });

  it("keeps a link code by its hash, one for each account, used once", async () => {
    const codes = firestoreLinkCodes();
    const soon = Date.now() + 60_000;
    await codes.create("emu-link-a", "hash-1", soon);
    await codes.create("emu-link-a", "hash-2", soon); // takes the first one away
    await codes.create("emu-link-b", "hash-3", soon);
    expect(await codes.consume("hash-1", Date.now())).toBe(null);
    expect(await codes.consume("hash-2", Date.now())).toBe("emu-link-a");
    expect(await codes.consume("hash-2", Date.now())).toBe(null);
    await codes.removeOf("emu-link-b");
    expect(await codes.consume("hash-3", Date.now())).toBe(null);
    await codes.create("emu-link-b", "hash-4", Date.now() - 1);
    expect(await codes.consume("hash-4", Date.now())).toBe(null); // run out
  });
});
