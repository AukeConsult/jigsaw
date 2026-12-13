import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore } from "../src/jigsaw/jigsaw-feed";
import type { AccountDirectory, AccountStore, TokenVerifier } from "../src/logons";
import { FeedItemData, FeedItemInput, JigsawSpec, LogonAccounts } from "../src/models";
import type { LogonToken } from "../src/models";
import { TEST_KEY_SECRET, memoryImages, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers, noTiles, anyoneMayPublish } from "./memory-plays";

anyoneMayPublish(); // (these tests are about something else than who may make things public)

// **Only an admin sets a class**, checked by the server with the real gate and the real levels (nothing here says who is an admin by itself, as `grade.test.ts` does): who says an admin's id without
// the admin's login is refused, and no save of anything else sets one. No test calls Firebase: tokens are fakes.

const tokenOf = (uid: string): LogonToken => ({ uid, email: `${uid}@example.com`, email_verified: true, firebase: { sign_in_provider: "google.com" } });
const KNOWN: Record<string, LogonToken> = { boss: tokenOf("fb-boss"), pub: tokenOf("fb-pub"), plain: tokenOf("fb-plain") };
const verifier: TokenVerifier = {
  async verify(idToken) {
    const token = KNOWN[idToken];
    if (!token) throw new Error("bad token");
    return token;
  },
};
const accounts: AccountStore = { sync: async (token) => ({ account: LogonAccounts.stored(token, undefined, () => "stamp"), created: true }), read: async () => ({}) };
const directory: AccountDirectory = { gone: async () => [] };

function memoryFeed(): FeedStore {
  const all = new Map<string, FeedItemData>();
  return {
    list: async () => [...all.values()],
    get: async (id) => all.get(id) ?? null,
    async add(input: FeedItemInput) {
      const item = { ...input, id: `pack-${all.size + 1}`, createdAt: 1 } as FeedItemData;
      all.set(item.id, item);
      return item;
    },
    async update(id, input) {
      if (!all.has(id)) return null;
      const item = { ...input, id, createdAt: 1 } as FeedItemData;
      all.set(id, item);
      return item;
    },
    remove: async (id) => all.delete(id),
  };
}

async function setup() {
  const users = memoryUsers("boss", "pub", "plain", "free");
  const jigsaws = memoryJigsaws();
  const packages = memoryFeed();
  const app = createJigsawApp({ ...noTiles(), feedPackages: packages, packagePictures: { list: async () => [] }, translator: { translate: async () => ({ made: {} }) }, users, plays: memoryPlays(), jigsaw: jigsaws, jigsawPieces: memoryPieces(), jigsawExists: async () => true, shareSecret: TEST_KEY_SECRET, accountPictures: memoryImages(), jigsawImages: memoryImages(), jigsawOriginals: memoryImages(), jigsawSearch: { load: async () => jigsaws.list(), ofOwner: async (u) => (await jigsaws.list()).filter((j) => j.ownerUid === u), forget() {} }, logons: { verifier, accounts, directory } });
  for (const [id, uid] of [["boss", "fb-boss"], ["pub", "fb-pub"], ["plain", "fb-plain"]]) await users.changeLogons(id, () => [uid]);
  await users.update("boss", { level: "admin" });
  await users.update("pub", { level: "publisher" });
  await users.update("free", { level: "admin" }); // an admin on paper: it needs no login, so anybody could say it is theirs
  const call = (method: "get" | "put" | "post" | "patch", path: string, as?: string, token?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    if (as) r.set("X-Jigsaw-User", as);
    if (token) r.set("Authorization", `Bearer ${token}`);
    return r;
  };
  const settings = { name: "Harbour", kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [] };
  const made = await call("post", "/jigsaw", "pub", "pub").send({ ...settings, ownerUid: "pub", grade: "A" });
  const pack = await call("post", "/jigsaw-packages", "pub", "pub").send({ masterLanguage: "en", title: "Summer", visibility: "everyone", grade: "A" });
  expect([made.status, pack.status]).toEqual([201, 201]);
  const picture = (made.body as JigsawSpec).id;
  const packId = pack.body.item.id as string;
  const grades = async () => [(await jigsaws.list()).find((j) => j.id === picture)!.grade, (await packages.get!(packId))!.grade];
  return { call, settings, picture, packId, grades };
}

/** who asks: the account in the header, and the login that comes with the call */
const NOT_ADMINS: [string, string | undefined, string | undefined][] = [
  ["nobody", undefined, undefined],
  ["an admin's id with no login", "boss", undefined],
  ["an admin's id with another's login", "boss", "pub"],
  ["an admin's id with a login that is not known", "boss", "forged"],
  ["the publisher, who owns it", "pub", "pub"],
  ["a plain account", "plain", "plain"],
  ["a login alone that is no admin's", undefined, "pub"],
  ["an admin on paper, who needs no login", "free", undefined],
];

describe("only an admin sets a class", () => {
  it("is refused to everybody else, for a picture and for a package", async () => {
    const { call, picture, packId, grades } = await setup();
    for (const [who, as, token] of NOT_ADMINS) {
      for (const path of [`/jigsaw/${picture}`, `/jigsaw-packages/${packId}`]) {
        const res = await call("patch", path, as, token).send({ grade: "A" });
        expect([401, 403], `${who}: ${path} answered ${res.status}`).toContain(res.status);
        // nor with another field along with it: nothing is saved then
        expect([401, 403]).toContain((await call("patch", path, as, token).send({ categories: ["nature"], grade: "B" })).status);
      }
    }
    expect(await grades()).toEqual([undefined, undefined]);
  });

  it("is not set by making or saving the whole, whoever does it", async () => {
    const { call, settings, picture, packId, grades } = await setup();
    expect(await grades()).toEqual([undefined, undefined]); // (both were made with grade A in what was sent)
    for (const who of ["pub", "boss"]) {
      expect((await call("put", `/jigsaw/${picture}`, who, who).send({ ...settings, ownerUid: "pub", grade: "A" })).status).toBe(200);
      expect((await call("put", `/jigsaw-packages/${packId}`, who, who).send({ masterLanguage: "en", title: "Summer", visibility: "everyone", grade: "A" })).status).toBe(200);
    }
    expect(await grades()).toEqual([undefined, undefined]);
  });

  it("is done with the admin's own login, also from inside another account, and a save by the owner leaves it", async () => {
    const { call, settings, picture, packId, grades } = await setup();
    expect((await call("patch", `/jigsaw/${picture}`, "boss", "boss").send({ grade: "A" })).status).toBe(200);
    expect((await call("patch", `/jigsaw-packages/${packId}`, "pub", "boss").send({ grade: "B" })).status).toBe(200);
    expect(await grades()).toEqual(["A", "B"]);
    // the owner cannot take it away or change it, neither alone nor by a save of the whole
    expect((await call("patch", `/jigsaw/${picture}`, "pub", "pub").send({ grade: "C" })).status).toBe(403);
    expect((await call("patch", `/jigsaw-packages/${packId}`, "pub", "pub").send({ grade: "C" })).status).toBe(403);
    expect((await call("put", `/jigsaw/${picture}`, "pub", "pub").send({ ...settings, ownerUid: "pub", grade: "C" })).status).toBe(200);
    expect((await call("put", `/jigsaw-packages/${packId}`, "pub", "pub").send({ masterLanguage: "en", title: "Winter", visibility: "everyone", grade: "C" })).status).toBe(200);
    expect(await grades()).toEqual(["A", "B"]);
  });
});
