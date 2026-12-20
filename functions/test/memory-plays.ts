import { beforeAll, beforeEach, vi } from "vitest";
import { UserLevels } from "../src/models/shared/user-level";
import type { LinkCodeStore } from "../src/logons/link-codes";
import type { Levels } from "../src/jigsaw/user-levels";
import type { UserStore } from "../src/jigsaw/jigsaw-users";
import { etagOf } from "../src/jigsaw/jigsaw-image";
import type { ImageStore, Picture, ThumbStore } from "../src/jigsaw/jigsaw-image";
import type { PlayRecord, PlayStore } from "../src/jigsaw/plays";
import type { ChallengeStore } from "../src/jigsaw/challenge-store";
import type { JigsawStore } from "../src/common/jigsaw-list";
import type { FeedStore } from "../src/jigsaw/jigsaw-feed";
import type { FavoriteStore } from "../src/jigsaw/jigsaw-favorites";
import type { FollowStore } from "../src/jigsaw/jigsaw-follows";
import type { PieceStore } from "../src/jigsaw/jigsaw-pieces";
import { ChallengeSpec, Follows, JigsawFollow, JigsawPiece, JigsawSpec, JigsawUserSpec, JigsawUsers, PlaySpec, Plays } from "../src/models";

/** the plays in memory: what the subcollection of a jigsaw is in the app */
export function memoryPlays(): PlayStore & { all: Map<string, Map<string, PlayRecord>> } {
  const all = new Map<string, Map<string, PlayRecord>>();
  const of = (id: string) => all.get(id) ?? all.set(id, new Map()).get(id)!;
  const roundPieces = new Map<string, JigsawPiece[]>(); // the pieces under a round that has a cut of its own, by `<jigsaw id>/<play id>`
  let n = 0;
  return {
    all,
    async create(jigsawId, play, positions, pieces) {
      const saved = { id: `play${++n}`, ...Plays.stored(play) } as PlaySpec;
      of(jigsawId).set(saved.id, { play: saved, positions });
      if (pieces) roundPieces.set(`${jigsawId}/${saved.id}`, pieces);
      return saved;
    },
    async roundPieces(jigsawId, playId) {
      return roundPieces.get(`${jigsawId}/${playId}`) ?? [];
    },
    async list(jigsawId, userId) {
      return [...of(jigsawId).values()].map((r) => r.play).filter((p) => !userId || p.userId === userId).sort((a, b) => b.startedAt - a.startedAt);
    },
    async latest(limit, before) {
      const moved = [...all.entries()]
        .flatMap(([jigsawId, rounds]) => [...rounds.values()].map((r) => ({ jigsawId, play: r.play })))
        .filter((r) => r.play.updatedAt !== undefined && (before === undefined || r.play.updatedAt < before))
        .sort((a, b) => b.play.updatedAt! - a.play.updatedAt!);
      const rounds = moved.slice(0, limit);
      return { rounds, ...(rounds.length === limit ? { next: rounds[limit - 1].play.updatedAt } : {}) };
    },
    async ofChallenge(jigsawId, challengeId) {
      return [...of(jigsawId).values()].map((r) => r.play).filter((p) => p.challengeId === challengeId);
    },
    async challenged(jigsawId) {
      const found = new Map<string, { challengeId: string; challengeOwner?: string }>();
      for (const { play } of of(jigsawId).values()) if (play.challengeId) found.set(`${play.challengeOwner}/${play.challengeId}`, { challengeId: play.challengeId, ...(play.challengeOwner ? { challengeOwner: play.challengeOwner } : {}) });
      return [...found.values()];
    },
    async listOfUser(userId) {
      return [...all.entries()].flatMap(([jigsawId, rounds]) => [...rounds.values()].filter((r) => r.play.userId === userId).map((r) => ({ jigsawId, play: r.play })));
    },
    async get(jigsawId, playId) {
      return of(jigsawId).get(playId) ?? null;
    },
    async update(jigsawId, playId, change) {
      const cur = of(jigsawId).get(playId);
      if (!cur) return null;
      const next = change(cur);
      of(jigsawId).set(playId, { play: { ...next.play, id: playId }, positions: next.positions });
      return of(jigsawId).get(playId)!;
    },
    async remove(jigsawId, playId) {
      return of(jigsawId).delete(playId);
    },
    async playedCounts() {
      return new Map([...all.entries()].map(([jigsawId, rounds]) => [jigsawId, [...rounds.values()].filter((r) => Plays.countsPublicly(r.play)).length] as const).filter(([, n]) => n > 0)); // finished public rounds only, as the real store counts
    },
    async has(jigsawId) {
      return [...of(jigsawId).values()].some((r) => !r.play.fresh);
    },
    async removeFresh(jigsawId) {
      for (const [id, r] of of(jigsawId)) if (r.play.fresh) of(jigsawId).delete(id);
    },
    async removeAll(jigsawId) {
      all.delete(jigsawId);
    },
  };
}

/** the challenges in memory: what `jigsaw-users/<id>/challenges` is in the app (a copy of each, as a database keeps one) */
export function memoryChallenges(): ChallengeStore & { all: Map<string, ChallengeSpec> } {
  const all = new Map<string, ChallengeSpec>();
  const key = (ownerId: string, id: string) => `${ownerId}/${id}`;
  const copy = (c: ChallengeSpec): ChallengeSpec => structuredClone(c);
  return {
    all,
    async get(ownerId, id) {
      const found = all.get(key(ownerId, id));
      return found ? copy(found) : null;
    },
    async create(challenge) {
      const k = key(challenge.ownerId, challenge.id);
      if (!all.has(k)) all.set(k, copy(challenge));
      return copy(all.get(k)!);
    },
    async put(challenge) {
      all.set(key(challenge.ownerId, challenge.id), copy(challenge));
    },
    async many(refs) {
      return refs.flatMap((r) => (all.has(key(r.ownerId, r.id)) ? [copy(all.get(key(r.ownerId, r.id))!)] : []));
    },
    async listed(limit, before) {
      return [...all.values()]
        .filter((c) => c.listedAt !== undefined && (before === undefined || c.listedAt < before))
        .sort((a, b) => b.listedAt! - a.listedAt!)
        .slice(0, limit)
        .map(copy);
    },
    async remove(ownerId, id) {
      all.delete(key(ownerId, id));
    },
    async removeOwnedBy(ownerId) {
      for (const k of [...all.keys()]) if (k.startsWith(`${ownerId}/`)) all.delete(k);
    },
  };
}

/** the users in memory: what the collection `jigsaw-users` is in the app (`names` are users that exist from the start, with the same UID and user name) */
export function memoryUsers(...names: string[]): UserStore {
  const users = new Map<string, JigsawUserSpec>(names.map((n) => [n, { id: n, username: n, name: n[0].toUpperCase() + n.slice(1), language: "en", createdAt: 1 }]));
  let n = 0;
  return {
    async list() {
      return [...users.values()].filter((u) => !u.anonymous).sort((a, b) => a.name.localeCompare(b.name));
    },
    async get(id) {
      return users.get(id) ?? null;
    },
    async findByUsername(username) {
      return [...users.values()].find((u) => u.username === username) ?? null;
    },
    async create(user) {
      if ([...users.values()].some((u) => u.username === user.username)) return null;
      const made = { id: `uid${++n}`, ...user };
      users.set(made.id, made);
      return made;
    },
    async byIds(ids) {
      return [...users.values()].filter((u) => ids.includes(u.id));
    },
    async createAnonymous({ language, createdAt }) {
      const made = { id: `anon${++n}`, username: "", name: "", language, createdAt, lastUsedAt: createdAt, anonymous: true };
      users.set(made.id, made);
      return made;
    },
    async anonymousUnusedSince(before, max) {
      return [...users.values()].filter((u) => u.anonymous && (u.lastUsedAt ?? 0) < before).slice(0, max);
    },
    async linkedTo(uid) {
      return [...users.values()].filter((u) => u.firebaseUids?.includes(uid)).sort((a, b) => a.name.localeCompare(b.name));
    },
    async remove(id) {
      return users.delete(id);
    },
    async setPublishedAt(id, was, next) {
      const user = users.get(id);
      if (!user || user.publishedAt !== was) return false;
      const { publishedAt: _was, ...rest } = user;
      users.set(id, next === undefined ? rest : { ...rest, publishedAt: next });
      return true;
    },
    async changeLogons(id, change) {
      const user = users.get(id);
      if (!user) return null;
      const now = JigsawUsers.logonsOf(user);
      const next = change(now);
      if (!Array.isArray(next)) return next;
      const { firebaseUids: _was, level: _level, ...rest } = user;
      users.set(id, next.length ? { ...rest, ...(user.level ? { level: user.level } : {}), firebaseUids: next } : rest); // open again: no level, as in the database
      return next;
    },
    async update(id, change) {
      const user = users.get(id);
      if (!user) return null;
      if (change.username !== undefined && [...users.values()].some((u) => u.id !== id && u.username === change.username)) return "taken";
      const { pictureAt: _picture, ...plain } = change; // the picture has a rule of its own, below
      users.set(id, { ...user, ...Object.fromEntries(Object.entries(plain).filter(([, value]) => value !== undefined)) });
      if (user.anonymous && (change.name || change.username)) delete users.get(id)!.anonymous; // it has a name: an account without one no more
      if (change.level === "user") {
        const { level: _was, ...bare } = users.get(id)!; // `user` is what none says, as in the database
        users.set(id, bare);
      }
      if (change.pictureAt !== undefined) {
        const { pictureAt: _was, ...bare } = users.get(id)!;
        users.set(id, change.pictureAt ? { ...bare, pictureAt: change.pictureAt } : bare);
      }
      return users.get(id)!;
    },
  };
}

/** the pictures in memory: what the files in Storage are in the app (the pictures of the accounts, in the tests) */
export function memoryImages(): ImageStore & { files: Map<string, Picture> } {
  const files = new Map<string, Picture>();
  return {
    files,
    async put(id, data, mime) {
      files.set(id, { data, mime, etag: etagOf(data) });
    },
    async get(id) {
      return files.get(id) ?? null;
    },
    async remove(id) {
      files.delete(id);
    },
  };
}

/** the secret of the keys of the pictures, in a test: the app asks Firestore for it when it is not given one */
export const TEST_KEY_SECRET = async (): Promise<string> => "test-secret-test-secret-test-secret-1";

/** the jigsaws in memory: what the collection `jigsaw` is in the app (ids are long enough for the routes of pictures and pieces) */
export function memoryJigsaws(): JigsawStore {
  const items: JigsawSpec[] = [];
  return {
    async list() {
      return [...items].reverse();
    },
    async add(input) {
      const saved = { id: `jigsaw-${items.length + 1}`, ...input, createdAt: items.length + 1 };
      items.push(saved);
      return saved;
    },
    async remove(id) {
      const i = items.findIndex((x) => x.id === id);
      if (i < 0) return false;
      items.splice(i, 1);
      return true;
    },
    async update(id, input) {
      const i = items.findIndex((x) => x.id === id);
      if (i < 0) return null;
      items[i] = { ...input, id, createdAt: items[i].createdAt };
      return items[i];
    },
  };
}


/** the pieces of the jigsaws in memory, with how many times they were read (a normal round reads them once) */
export function memoryPieces(): PieceStore & { docs: Map<string, JigsawPiece[]>; reads: () => number } {
  const docs = new Map<string, JigsawPiece[]>();
  let reads = 0;
  return {
    docs,
    reads: () => reads,
    async list(id) {
      reads++;
      return [...(docs.get(id) ?? [])].sort((a, b) => a.number - b.number);
    },
    async replaceAll(id, pieces) {
      docs.set(id, pieces);
      return true;
    },
    async removeAll(id) {
      docs.delete(id);
    },
  };
}

/** Lets every account make things public, for the tests that are about something else (called at the top of their file): who may is tested by `owner-public.test.ts`, which does not call it. */
export function anyoneMayPublish(): void {
  const allow = () => void vi.spyOn(UserLevels, "visibilityError").mockReturnValue("");
  beforeAll(allow);
  beforeEach(allow);
}

/** every account is a publisher, so a test can make packages and many pictures as anybody (the accounts of the tests have no login, so a level kept on them would not count: see `UserLevels.of`) */
export const PUBLISHER: Levels = { of: async () => "publisher", forget() {} };

/** no tiles beside the pictures: the three collections of the home page are empty */
export const noTiles = () => {
  const none = (): FeedStore => ({ list: async () => [], add: async () => ({}) as never, update: async () => null, remove: async () => false });
  return { feedInfo: none(), feedOffers: none(), feedPackages: none() };
};

export function memoryThumbs(): ThumbStore & { files: Map<string, { data: Buffer; of: string }> } {
  const files = new Map<string, { data: Buffer; of: string }>();
  return {
    files,
    async get(id, of) {
      const kept = files.get(id);
      return kept && kept.of === of ? kept.data : null;
    },
    async put(id, data, of) {
      files.set(id, { data, of });
    },
    async remove(id) {
      files.delete(id);
    },
  };
}

/** the favorites in memory: what the collection `jigsaw-favorites` is in the app */
export function memoryFavorites(): FavoriteStore {
  const all = new Set<string>(); // `<user id> <jigsaw id>`
  return {
    async list(userId) {
      return [...all].filter((key) => key.startsWith(`${userId} `)).map((key) => key.slice(userId.length + 1));
    },
    async add(userId, jigsawId) {
      all.add(`${userId} ${jigsawId}`);
    },
    async remove(userId, jigsawId) {
      all.delete(`${userId} ${jigsawId}`);
    },
    async removeAllOf(jigsawId) {
      for (const key of all) if (key.endsWith(` ${jigsawId}`)) all.delete(key);
    },
  };
}

/** the follows in memory: what the collection `jigsaw-follows` is in the app */
export function memoryFollows(): FollowStore & { all: Map<string, JigsawFollow> } {
  const all = new Map<string, JigsawFollow>();
  const drop = (gone: (f: JigsawFollow) => boolean) => {
    for (const [key, follow] of all) if (gone(follow)) all.delete(key);
  };
  return {
    all,
    list: async (userId) => [...all.values()].filter((f) => f.userId === userId),
    add: async (follow) => void all.set(Follows.idOf(follow.userId, follow.kind, follow.targetId), follow),
    remove: async (userId, kind, targetId) => void all.delete(Follows.idOf(userId, kind, targetId)),
    removeAllBy: async (userId) => drop((f) => f.userId === userId),
    removeAllOf: async (targetId) => drop((f) => f.targetId === targetId),
  };
}

/** The link codes by their hash, one for each account, as the Firestore store keeps them. */
export function memoryCodes(): LinkCodeStore {
  const codes = new Map<string, { userId: string; expiresAt: number }>(); // by hash
  const removeOf = async (userId: string) => {
    for (const [hash, code] of codes) if (code.userId === userId) codes.delete(hash);
  };
  return {
    async create(userId, hash, expiresAt) {
      await removeOf(userId); // one code at a time
      codes.set(hash, { userId, expiresAt });
    },
    async consume(hash, now) {
      const code = codes.get(hash);
      if (!code) return null;
      codes.delete(hash);
      return code.expiresAt > now ? code.userId : null;
    },
    removeOf,
  };
}

/** what an admin chose for the daily picture, in memory (one for each date, as the real store keeps it) */
export function memoryDaily(): import("../src/jigsaw/daily-store").DailyStore & { all: Map<string, import("../src/models").DailyEntry> } {
  const all = new Map<string, import("../src/models").DailyEntry>();
  return {
    all,
    async get(date) {
      return all.get(date) ?? null;
    },
    async from(date) {
      return [...all.values()].filter((e) => e.date >= date).sort((a, b) => (a.date < b.date ? -1 : 1));
    },
    async put(entry) {
      all.set(entry.date, entry);
    },
    async remove(date) {
      return all.delete(date);
    },
  };
}
