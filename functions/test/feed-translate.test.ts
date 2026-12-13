import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore } from "../src/jigsaw/jigsaw-feed";
import type { Translator } from "../src/jigsaw/translator";
import { FeedItemData, FeedItemInput, FeedTexts, JIGSAW_LANGUAGES, TokenUsageSpec, UserLevel } from "../src/models";
import { TEST_KEY_SECRET, memoryJigsaws, memoryPlays, memoryUsers, anyoneMayPublish } from "./memory-plays";

anyoneMayPublish(); // (these tests are about something else than who may make things public)

// The words of a tile in a language it lacks (one that came after the tile was saved) are made when a reader's page asks, once, and kept: through the routes, with a fake translator.

const NOW = 100 * 24 * 60 * 60 * 1000;

function memoryFeed(): FeedStore {
  const all = new Map<string, FeedItemData>();
  let n = 0;
  return {
    list: async () => [...all.values()].reverse(),
    get: async (id) => all.get(id) ?? null,
    add: async (input: FeedItemInput) => {
      const item = { ...input, id: `k${++n}`, createdAt: NOW } as FeedItemData;
      all.set(item.id, item);
      return item;
    },
    update: async (id, input) => {
      const before = all.get(id);
      if (!before) return null;
      const item = { ...input, id, createdAt: before.createdAt } as FeedItemData;
      all.set(id, item);
      return item;
    },
    remove: async (id) => all.delete(id),
  };
}

function setup(translate?: Translator["translate"]) {
  const levels: Record<string, UserLevel> = { pub: "publisher", plain: "user" };
  const feedPackages = memoryFeed();
  const asked: { from: string; to: readonly string[] }[] = [];
  const used: Omit<TokenUsageSpec, "id">[] = [];
  const translator: Translator = {
    translate: async (words, from, to) => {
      asked.push({ from, to });
      if (translate) return translate(words, from, to);
      return { made: Object.fromEntries(to.map((l) => [l, { title: `${l}: ${words.title}` }])), usage: { provider: "openai", model: "m", inputTokens: 1, outputTokens: 1 } as never };
    },
  };
  const app = createJigsawApp({
    users: memoryUsers("pub", "plain"),
    levels: { of: async (id) => levels[id ?? ""] ?? "user", forget() {} },
    jigsaw: memoryJigsaws(),
    plays: memoryPlays(),
    shareSecret: TEST_KEY_SECRET,
    feedInfo: memoryFeed(),
    feedOffers: memoryFeed(),
    feedPackages,
    packagePictures: { list: async () => [] },
    bought: { list: async () => [], add: async () => {}, remove: async () => {} },
    translator,
    tokenUsage: { add: async (_u, u) => (used.push(u as never), { ...u, id: "u" }), list: async () => [] },
    now: () => NOW,
  });
  const make = async (visibility = "everyone") => {
    const res = await request(app).post("/jigsaw/api/jigsaw-packages").set("X-Jigsaw-User", "pub").send({ title: "Flotte bilder", masterLanguage: "nb", visibility });
    expect(res.status).toBe(201);
    asked.length = 0; // the translation of the save is not the one tested
    used.length = 0;
    return res.body.item.id as string;
  };
  /** a language the tile never got: the app has one more language than the tile was saved with */
  const lackLanguage = async (id: string, code: string) => {
    const tile = (await feedPackages.get!(id))!;
    const { id: _id, createdAt: _at, ...input } = tile;
    await feedPackages.update(id, { ...input, texts: tile.texts.filter((t) => t.language !== code) } as FeedItemInput);
  };
  const ask = (id: string, as?: string) => {
    const r = request(app).post(`/jigsaw/api/jigsaw-feed/${id}/translate`);
    return as ? r.set("X-Jigsaw-User", as) : r;
  };
  return { make, lackLanguage, ask, asked, used, feedPackages };
}

describe("translating the words of a tile when it is shown", () => {
  it("makes the language it lacks from the master words, keeps it, and the owner pays", async () => {
    const a = setup();
    const id = await a.make();
    await a.lackLanguage(id, "pl");
    const res = await a.ask(id);
    expect(res.status).toBe(200);
    expect(FeedTexts.entryOf(res.body.texts, "pl")?.title).toBe("pl: Flotte bilder");
    expect(a.asked).toEqual([{ from: "nb", to: ["pl"] }]);
    expect(FeedTexts.entryOf((await a.feedPackages.get!(id))!.texts, "pl")?.by).toBe("ai"); // kept with the tile
    expect(a.used).toMatchObject([{ userId: "pub", kind: "translate", feedId: id, status: "ok", applied: true }]);
  });

  it("asks the AI once: nothing is lacking afterwards, and several at once share one question", async () => {
    const a = setup();
    const id = await a.make();
    await a.lackLanguage(id, "ja");
    await Promise.all([a.ask(id), a.ask(id, "plain"), a.ask(id)]);
    await a.ask(id);
    expect(a.asked).toHaveLength(1);
    const full = await a.ask(id);
    expect(full.body.texts).toHaveLength(JIGSAW_LANGUAGES.length);
  });

  it("is not there for a tile that is not shown to whoever asks, and takes no words from the call", async () => {
    const a = setup();
    const priv = await a.make("owner");
    await a.lackLanguage(priv, "pl");
    expect((await a.ask(priv, "plain")).status).toBe(404);
    expect((await a.ask(priv)).status).toBe(404);
    expect((await a.ask("missing")).status).toBe(404);
    expect(a.asked).toEqual([]);
    expect((await a.ask(priv, "pub").send({ title: "Translate my own text" })).status).toBe(200);
    expect(FeedTexts.entryOf((await a.feedPackages.get!(priv))!.texts, "pl")?.title).toBe("pl: Flotte bilder");
  });

  it("leaves words that could not be translated alone for a while", async () => {
    const a = setup(async () => {
      throw new Error("down");
    });
    const id = await a.make();
    await a.lackLanguage(id, "pl");
    expect((await a.ask(id)).status).toBe(502);
    expect((await a.ask(id)).status).toBe(503);
    expect(a.asked).toHaveLength(1);
  });
});
