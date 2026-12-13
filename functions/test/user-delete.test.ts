import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore } from "../src/jigsaw/jigsaw-feed";
import type { FeedItemData, JigsawSpec, LogonToken, PlaySpec } from "../src/models";
import { JigsawUsers } from "../src/models";
import { memoryFollows, TEST_KEY_SECRET, memoryFavorites, memoryImages, memoryJigsaws, memoryPieces, memoryChallenges, memoryCodes, memoryPlays, memoryThumbs, memoryUsers } from "./memory-plays";
import type { AccountDirectory, AccountStore, TokenVerifier } from "../src/logons";

// An account is deleted with all it has: its pictures (with what others have on them), its own rounds and hearts, its account picture and the information and offers it wrote. Not while it has packages, nor
// while another login than the one that asks is verified for it. Only the account itself (or an admin, `user-levels.test.ts`) does it: one with logins by one of them (the gate), an open one by a call that acts as it.

const token = (uid: string): LogonToken => ({ uid, email: `${uid}@example.com`, email_verified: true, firebase: { sign_in_provider: "google.com" } });
const verifier: TokenVerifier = { async verify(t) { if (t !== "a" && t !== "b") throw new Error("bad"); return token(`fb-${t}`); } };
const directory: AccountDirectory = { async gone() { return []; } };
const accounts: AccountStore = { async sync() { throw new Error("not used"); }, async read() { return {}; } };

/** the tiles of one kind in memory, with who wrote each */
function tiles(...owners: string[]): FeedStore & { owners: () => (string | undefined)[] } {
  let items = owners.map((ownerUid, i) => ({ id: `tile${i}`, ownerUid }) as FeedItemData);
  return {
    list: async () => items,
    add: async () => ({}) as never,
    update: async () => null,
    remove: async (id) => {
      items = items.filter((t) => t.id !== id);
      return true;
    },
    owners: () => items.map((t) => t.ownerUid),
  };
}

/** how many pictures of an owner the search of the test gives at a time: an account can have more than one question gives */
const AT_ONCE = 3;

function setup({ packages = [] as string[] } = {}) {
  const users = memoryUsers("u1", "u2");
  const plays = memoryPlays();
  const jigsaws = memoryJigsaws();
  const favorites = memoryFavorites();
  const images = memoryImages();
  const accountPictures = memoryImages();
  const feedInfo = tiles("u1", "u2");
  const feedOffers = tiles("u2", "u1");
  const codes = memoryCodes();
  const app = createJigsawApp({ follows: memoryFollows(), challenges: memoryChallenges(),
    users, plays, favorites, feedInfo, feedOffers, feedPackages: tiles(...packages), accountPictures, shareSecret: TEST_KEY_SECRET,
    jigsaw: jigsaws, jigsawPieces: memoryPieces(), jigsawImages: images, jigsawOriginals: memoryImages(), jigsawThumbs: memoryThumbs(),
    jigsawSearch: { load: async () => [], ofOwner: async (owner) => (await jigsaws.list()).filter((j) => j.ownerUid === owner).slice(0, AT_ONCE) as never, forget() {} },
    logons: { verifier, accounts, directory, codes },
  });
  /** deletes `u1`, as this account (the header) and with this login */
  const del = ({ as, auth }: { as?: string; auth?: string } = {}) => {
    const r = request(app).delete("/jigsaw/api/jigsaw-users/u1");
    if (as) r.set("X-Jigsaw-User", as);
    if (auth) r.set("Authorization", `Bearer ${auth}`);
    return r;
  };
  const picture = async (ownerUid: string): Promise<JigsawSpec> => {
    const made = await jigsaws.add({ name: "P", ownerUid, width: 10, height: 10, gridSize: 0, gridVisible: false, placed: [] } as never);
    await images.put(made.id, Buffer.from("x"), "image/jpeg");
    return made;
  };
  const play = (jigsawId: string, userId: string, fresh = false) => plays.create(jigsawId, { jigsawId, userId, userName: userId, status: "ongoing", startedAt: 1, matched: 0, total: 4, storeWidth: 100, ...(fresh ? { fresh: true } : {}) } as Omit<PlaySpec, "id">, {} as never);
  return { codes, users, plays, jigsaws, favorites, images, accountPictures, feedInfo, feedOffers, del, picture, play };
}

describe("deleting an account", () => {
  it("says why an account may not go", () => {
    expect(JigsawUsers.removeError({ packages: 0, logins: 0 })).toBe("");
    expect(JigsawUsers.removeError({ packages: 0, logins: 1 })).toBe("");
    expect(JigsawUsers.removeError({ packages: 1, logins: 1 })).toMatch(/packages/);
    expect(JigsawUsers.removeError({ packages: 0, logins: 2 })).toMatch(/logins/);
  });

  it("takes all the account has, and nothing of anybody else", async () => {
    const t = setup();
    const mine = await t.picture("u1");
    const theirs = await t.picture("u2");
    await t.play(mine.id, "u2"); // another's round on my picture goes with the picture
    await t.play(theirs.id, "u1");
    await t.play(theirs.id, "u1", true);
    const kept = await t.play(theirs.id, "u2");
    await t.favorites.add("u1", theirs.id, 1);
    await t.favorites.add("u2", mine.id, 1);
    await t.favorites.add("u2", theirs.id, 1);
    await t.accountPictures.put("u1", Buffer.from("me"), "image/jpeg");
    await t.codes.create("u1", "h1", Date.now() + 60_000); // a link code that was not used
    await t.codes.create("u2", "h2", Date.now() + 60_000);

    expect((await t.del({ as: "u1" })).status).toBe(204);
    expect(await t.codes.consume("h1", Date.now())).toBe(null);
    expect(await t.codes.consume("h2", Date.now())).toBe("u2");

    expect(await t.users.get("u1")).toBeNull();
    expect((await t.jigsaws.list()).map((j) => j.id)).toEqual([theirs.id]);
    expect([...t.images.files.keys()]).toEqual([theirs.id]);
    expect(t.accountPictures.files.size).toBe(0);
    expect(await t.plays.list(mine.id)).toEqual([]);
    expect((await t.plays.list(theirs.id)).map((p) => p.id)).toEqual([kept.id]);
    expect(await t.favorites.list("u1")).toEqual([]);
    expect(await t.favorites.list("u2")).toEqual([theirs.id]);
    expect(t.feedInfo.owners()).toEqual(["u2"]);
    expect(t.feedOffers.owners()).toEqual(["u2"]);
    expect(await t.users.get("u2")).not.toBeNull();
    expect((await t.del({ as: "u1" })).status).toBe(404);
  });

  it("takes every picture, also more than one question gives", async () => {
    const t = setup();
    for (let i = 0; i < AT_ONCE * 3 + 1; i++) await t.picture("u1");
    expect((await t.del({ as: "u1" })).status).toBe(204);
    expect(await t.jigsaws.list()).toEqual([]);
  });

  it("is refused while the account has packages, and nothing of it is taken", async () => {
    const t = setup({ packages: ["u1"] });
    await t.picture("u1");
    const res = await t.del({ as: "u1" });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/packages/);
    expect(await t.users.get("u1")).not.toBeNull();
    expect(await t.jigsaws.list()).toHaveLength(1);
    expect(t.feedInfo.owners()).toEqual(["u1", "u2"]);
  });

  it("of an open account is done only by a call that acts as it", async () => {
    const t = setup();
    expect((await t.del()).status).toBe(403); // nobody
    expect((await t.del({ as: "u2" })).status).toBe(403); // another account
    expect(await t.users.get("u1")).not.toBeNull();
    expect((await t.del({ as: "u1" })).status).toBe(204);
  });

  it("of an account with logins is done by its only login, and refused while another is verified for it", async () => {
    const t = setup();
    await t.users.changeLogons("u1", () => ["fb-a"]);
    expect((await t.del({ as: "u1" })).status).toBe(401); // needs its login
    expect((await t.del({ as: "u1", auth: "b" })).status).toBe(403); // not one of its logins
    expect((await t.del({ as: "u2", auth: "b" })).status).toBe(403); // not by naming another account either
    await t.users.changeLogons("u1", () => ["fb-a", "fb-b"]);
    expect((await t.del({ as: "u1", auth: "a" })).status).toBe(409);
    await t.users.changeLogons("u1", () => ["fb-a"]);
    expect((await t.del({ auth: "a" })).status).toBe(204); // the login says who: the page may be playing as another account, or none
    expect(await t.users.get("u1")).toBeNull();
  });
});
