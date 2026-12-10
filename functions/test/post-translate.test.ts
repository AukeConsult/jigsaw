import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore } from "../src/jigsaw/jigsaw-feed";
import type { PostBodyStore } from "../src/jigsaw/post-bodies";
import { BodyTranslator, configuredBodyTranslator, openAiBodyTranslator, readBodyTranslation } from "../src/jigsaw/body-translator";
import { AiFailed, AiUnavailable } from "../src/common/openai-chat";
import { AiUsage, FeedItemData, FeedItemInput, JIGSAW_LANGUAGES, POST_BODY_MAX, PostBodies, PostBody, TokenUsageSpec, UserLevel } from "../src/models";
import type { Translator } from "../src/jigsaw/translator";
import { memoryUsers, TEST_KEY_SECRET } from "./memory-plays";

// Step 2 of the posts (`docs/info-posts-plan.md`): the body is made in the other languages when the post is saved (within a time) and, for the language a reader asks for, when it is first shown. No test calls
// Firestore or OpenAI.

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;
const OTHERS = JIGSAW_LANGUAGES.map((l) => l.code).filter((c) => c !== "en");
const usage: AiUsage = { provider: "openai", model: "m", inputTokens: 10, outputTokens: 20, totalTokens: 30 };
const TEXT = "# Hello\n\nThe whole post, with [a picture](picture:abc12345) and ![an image](image:img1).";

describe("what a translation must keep (the model)", () => {
  it("is where the links, images and picture cards lead: the words change, the places never, in any order", () => {
    const original = "A [link](https://example.com) and a [page](/play/list), ![alt](image:a1)\n\n::picture[p1]\n\n`[code](ignored)`";
    expect(PostBodies.targets(original)).toEqual(["/play/list", "::picture[p1]", "https://example.com", "image:a1"]);
    const translated = "Ein ![Bild](image:a1) und eine [Seite](/play/list), [Link](https://example.com)\n\n::picture[p1]";
    expect(PostBodies.sameTargets(original, translated)).toBe(true);
    expect(PostBodies.sameTargets(original, translated.replace("/play/list", "/play/other"))).toBe(false);
    expect(PostBodies.sameTargets(original, translated.replace("::picture[p1]", ""))).toBe(false);
    expect(PostBodies.sameTargets(original, `${translated}\n\n[extra](https://evil.example)`)).toBe(false);
    expect(PostBodies.sameTargets("no links", "keine Links")).toBe(true);
  });

  it("is cut in parts at paragraphs, never inside a fence, and put together again without losing a word", () => {
    const paragraph = (n: number) => `Paragraph ${n} ` + "word ".repeat(40).trim();
    const fenced = ["```", "code line one", "", "code line two after a blank line", "```"].join("\n");
    const text = [paragraph(1), paragraph(2), fenced, paragraph(3), paragraph(4)].join("\n\n");
    const parts = PostBodies.chunks(text, 600);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join("\n\n")).toBe(text);
    expect(parts.some((p) => p.includes("```") && p.includes("code line one") && p.includes("code line two"))).toBe(true); // a fence is in one part
    expect(PostBodies.chunks(text, 100000)).toEqual([text]);
    expect(PostBodies.chunks("A\n\n\n\n\nB", 100000)).toEqual(["A\n\nB"]); // blank lines become one
    expect(PostBodies.chunks("   \n\n")).toEqual([]);
    const long = "x".repeat(5000);
    expect(PostBodies.chunks(`${long}\n\nshort`, 3000)).toEqual([long, "short"]); // one paragraph longer than a part is a part
  });
});

describe("the translator that asks OpenAI", () => {
  const settings = { apiKey: "k", model: "m", detail: "low" as const };
  const answer = (markdown: unknown) => ({ choices: [{ message: { content: JSON.stringify({ markdown }) } }], usage: { prompt_tokens: 5, completion_tokens: 7, total_tokens: 12 } });
  /** a fetch that answers every question with the text it was given, in capitals (what is in parentheses is left as it was), and remembers what it was asked */
  function fetching(make: (sent: string) => unknown = (sent) => sent.toUpperCase().replace(/\(([^)]*)\)/g, (m) => m.toLowerCase())) {
    const asked: { system: string; markdown: string }[] = [];
    const fetchFn = (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { messages: { role: string; content: string }[] };
      const markdown = (JSON.parse(body.messages[1].content) as { markdown: string }).markdown;
      asked.push({ system: body.messages[0].content, markdown });
      return { ok: true, status: 200, json: async () => answer(make(markdown)) };
    }) as unknown as typeof fetch;
    return { fetchFn, asked };
  }

  it("asks for a part at a time, in the language, and puts the parts together with what they used added up", async () => {
    const { fetchFn, asked } = fetching();
    const text = [1, 2, 3, 4].map((n) => `Paragraph ${n} ` + "word ".repeat(150).trim()).join("\n\n"); // about 3,800 characters: two parts
    const out = await openAiBodyTranslator(settings, fetchFn).translate(text, "en", "nb");
    expect(asked).toHaveLength(2);
    expect(asked[0].system).toContain("Norsk");
    expect(asked[0].system).toContain("English");
    expect(out.markdown).toBe(text.toUpperCase());
    expect(out.usage).toMatchObject({ inputTokens: 10, outputTokens: 14, totalTokens: 24 });
  });

  it("refuses an answer whose link or image leads somewhere else, with what the call used", async () => {
    const { fetchFn } = fetching((sent) => sent.replace("picture:abc12345", "picture:other"));
    const error = (await openAiBodyTranslator(settings, fetchFn).translate(TEXT, "en", "nb").catch((e: unknown) => e)) as AiFailed;
    expect(error).toBeInstanceOf(AiFailed);
    expect(error.message).toMatch(/where a link or an image leads/);
    expect(error.usage).toMatchObject({ totalTokens: 12 });
    expect(readBodyTranslation({ markdown: "  " }, "x")).toEqual({ error: "OpenAI gave no text." });
    expect(readBodyTranslation({ markdown: 5 }, "x")).toEqual({ error: "OpenAI gave no text." });
    expect(readBodyTranslation({ markdown: " Fine. " }, "x")).toEqual({ markdown: "Fine." });
  });

  it("refuses a text that is too long to keep", async () => {
    const { fetchFn } = fetching(() => "x".repeat(POST_BODY_MAX + 1));
    await expect(openAiBodyTranslator(settings, fetchFn).translate("Short.", "en", "nb")).rejects.toThrow(/at most/);
  });

  it("stops when it is aborted, and is unavailable without settings", async () => {
    const { fetchFn, asked } = fetching();
    const stop = new AbortController();
    stop.abort();
    await expect(openAiBodyTranslator(settings, fetchFn).translate(TEXT, "en", "nb", stop.signal)).rejects.toThrow();
    expect(asked).toEqual([]);
    await expect(configuredBodyTranslator({}, fetchFn).translate(TEXT, "en", "nb")).rejects.toBeInstanceOf(AiUnavailable);
  });
});

// ---- the routes -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

function memoryFeed(): FeedStore {
  const all = new Map<string, FeedItemData>();
  let n = 0;
  return {
    async list() {
      return [...all.values()].reverse();
    },
    async get(id) {
      return all.get(id) ?? null;
    },
    async add(input: FeedItemInput) {
      const id = `t${++n}`;
      const item = { ...input, id, createdAt: NOW } as FeedItemData;
      all.set(id, item);
      return item;
    },
    async update(id, input) {
      const before = all.get(id);
      if (!before) return null;
      const item = { ...input, id, createdAt: before.createdAt } as FeedItemData;
      all.set(id, item);
      return item;
    },
    async remove(id) {
      return all.delete(id);
    },
  };
}

function memoryBodies(): PostBodyStore & { all: Map<string, Map<string, PostBody>> } {
  const all = new Map<string, Map<string, PostBody>>();
  return {
    all,
    async list(id) {
      return [...(all.get(id)?.values() ?? [])];
    },
    async put(id, body) {
      all.set(id, (all.get(id) ?? new Map()).set(body.language, body));
    },
    async remove(id, language) {
      all.get(id)?.delete(language);
    },
    async removeAll(id) {
      all.delete(id);
    },
  };
}

/** a body translator that writes the language in front of the text; it can be made to fail for some languages, to take its time, and it remembers what it was asked */
function fakeBodies(options: { failFor?: string[]; unavailable?: boolean; hang?: boolean; delayMs?: number } = {}): BodyTranslator & { asked: string[]; aborted: string[] } {
  const asked: string[] = [];
  const aborted: string[] = [];
  return {
    asked,
    aborted,
    async translate(markdown, _from, to, signal) {
      asked.push(to);
      if (options.unavailable) throw new AiUnavailable("OPENAI_API_KEY is not set.");
      if (options.hang) {
        await new Promise<never>((_, reject) =>
          signal?.addEventListener("abort", () => {
            aborted.push(to);
            reject(new Error("aborted"));
          }),
        );
      }
      if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      if (options.failFor?.includes(to)) throw new AiFailed("OpenAI gave no text.", usage);
      return { markdown: `[${to}] ${markdown}`, usage };
    },
  };
}

const tileWords: Translator = {
  async translate(words, _from, to) {
    return { made: Object.fromEntries(to.map((l) => [l, { title: `${words.title} ${l}`, text: words.text ? `${words.text} ${l}` : undefined }])), usage };
  },
};

/** What apps of one test share: the tiles, the bodies and what the AI used, so a second app is the same service with another AI (one that works, or not). */
function stores() {
  return { feedInfo: memoryFeed(), postBodies: memoryBodies(), kept: [] as { userId: string; usage: Omit<TokenUsageSpec, "id"> }[] };
}

function setup(translator: BodyTranslator, shared: ReturnType<typeof stores> = stores(), bodyBudgetMs?: number) {
  const levels: Record<string, UserLevel> = { boss: "admin", pub: "publisher", pub2: "publisher", plain: "user" };
  const { feedInfo, postBodies, kept } = shared;
  const app = createJigsawApp({
    shareSecret: TEST_KEY_SECRET,
    users: memoryUsers("boss", "pub", "pub2", "plain"),
    levels: { of: async (id) => levels[id ?? ""] ?? "user", forget() {} },
    feedInfo,
    feedOffers: memoryFeed(),
    feedPackages: memoryFeed(),
    postBodies,
    bodyTranslator: translator,
    bodyBudgetMs,
    packagePictures: { list: async () => [] },
    translator: tileWords,
    tokenUsage: { add: async (userId, u) => (kept.push({ userId, usage: u }), { ...u, id: `u${kept.length}` }), list: async () => [] },
    now: () => NOW,
  });
  const call = (method: "get" | "post" | "put" | "delete", path: string, as?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    if (as) r.set("X-Jigsaw-User", as);
    return r;
  };
  return { call, postBodies, kept, shared };
}

const info = { masterLanguage: "en", title: "A post", text: "The ingress.", visibility: "everyone" };
const bodiesOf = (postBodies: ReturnType<typeof memoryBodies>, id: string) => postBodies.all.get(id) ?? new Map<string, PostBody>();

describe("saving a post", () => {
  it("makes the body in every other language, as the AI's, from the fingerprint of the master text", async () => {
    const translator = fakeBodies();
    const { call, postBodies, kept } = setup(translator);
    const res = await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT });
    expect(res.status).toBe(201);
    expect(res.body.bodyTranslation).toBe("done");
    expect(res.body.translation).toBe("done"); // the words of the tile are made as they always were
    const id = res.body.item.id as string;
    const bodies = bodiesOf(postBodies, id);
    expect([...bodies.keys()].sort()).toEqual(["en", ...OTHERS].sort());
    expect(bodies.get("en")).toEqual({ language: "en", markdown: TEXT, by: "author" });
    expect(bodies.get("nb")).toEqual({ language: "nb", markdown: `[nb] ${TEXT}`, by: "ai", sourceHash: PostBodies.hashOf(TEXT) });
    expect(PostBodies.outOfDate([...bodies.values()], "en", OTHERS)).toEqual([]);
    expect([...translator.asked].sort()).toEqual([...OTHERS].sort());
    // what every call used is kept for the account that saved (and the words of the tile as before)
    expect(kept.filter((k) => k.usage.kind === "translate")).toHaveLength(OTHERS.length + 1);
    expect(kept.every((k) => k.userId === "pub")).toBe(true);
  });

  it("makes nothing again when the text is the same, and only what is out of date when it changed; an author's own entry is never overwritten", async () => {
    const translator = fakeBodies();
    const { call, postBodies } = setup(translator);
    const id = (await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT })).body.item.id as string;
    bodiesOf(postBodies, id).set("nb", { language: "nb", markdown: "Min egen norsk", by: "author" }); // corrected by hand
    translator.asked.length = 0;

    const same = await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, markdown: TEXT });
    expect(same.body.bodyTranslation).toBe("none");
    expect(translator.asked).toEqual([]);

    const longer = `${TEXT}\n\nA new paragraph.`;
    const changed = await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, markdown: longer });
    expect(changed.body.bodyTranslation).toBe("done");
    expect([...translator.asked].sort()).toEqual(OTHERS.filter((l) => l !== "nb").sort());
    expect(bodiesOf(postBodies, id).get("nb")?.markdown).toBe("Min egen norsk");
    expect(bodiesOf(postBodies, id).get("de")?.markdown).toContain("A new paragraph.");
    expect(bodiesOf(postBodies, id).get("de")?.sourceHash).toBe(PostBodies.hashOf(longer));
  });

  it("asks for nothing when no text is sent, and the answer has no word about the body", async () => {
    const translator = fakeBodies();
    const { call } = setup(translator);
    const id = (await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT })).body.item.id as string;
    translator.asked.length = 0;
    const res = await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, title: "Only the title" });
    expect(res.body).not.toHaveProperty("bodyTranslation");
    expect(translator.asked).toEqual([]);
    const plain = await call("post", "/jigsaw-info", "pub").send(info);
    expect(plain.body).not.toHaveProperty("bodyTranslation");
  });

  it("is saved whatever comes of the AI: some languages failing is partial, all failing is failed, no settings is unavailable", async () => {
    const some = setup(fakeBodies({ failFor: ["nb", "sv"] }));
    const partial = await some.call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT });
    expect(partial.status).toBe(201);
    expect(partial.body.bodyTranslation).toBe("partial");
    expect(bodiesOf(some.postBodies, partial.body.item.id).has("nb")).toBe(false);
    expect(bodiesOf(some.postBodies, partial.body.item.id).has("de")).toBe(true);
    expect(some.kept.filter((k) => k.usage.status === "failed")).toHaveLength(2); // spent all the same

    const all = setup(fakeBodies({ failFor: OTHERS }));
    const failed = await all.call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT });
    expect(failed.status).toBe(201);
    expect(failed.body.bodyTranslation).toBe("failed");
    expect(bodiesOf(all.postBodies, failed.body.item.id).get("en")?.markdown).toBe(TEXT);

    const none = setup(fakeBodies({ unavailable: true }));
    const unavailable = await none.call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT });
    expect(unavailable.status).toBe(201);
    expect(unavailable.body.bodyTranslation).toBe("unavailable");
  });

  it("waits only so long: a language still going when the time is out is stopped and left", async () => {
    const translator = fakeBodies({ hang: true });
    const { call, postBodies } = setup(translator, stores(), 30);
    const started = Date.now();
    const res = await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(res.status).toBe(201);
    expect(res.body.bodyTranslation).toBe("failed");
    expect([...translator.aborted].sort()).toEqual([...OTHERS].sort());
    expect([...bodiesOf(postBodies, res.body.item.id).keys()]).toEqual(["en"]);
  });
});

describe("a reader asks for a language", () => {
  const ask = (call: ReturnType<typeof setup>["call"], id: string, language: unknown, as?: string) => call("post", `/jigsaw-feed/${id}/body/translate`, as).send({ language });

  /** a post saved when the AI could not be reached (only the master body); the stores are then given to a service whose AI works */
  async function saved(extra: Record<string, unknown> = {}) {
    const shared = stores();
    const before = setup(fakeBodies({ unavailable: true }), shared);
    const id = (await before.call("post", "/jigsaw-info", "pub").send({ ...info, ...extra, markdown: TEXT })).body.item.id as string;
    return { shared, id, before };
  }

  it("makes that language only, keeps it, and charges the owner of the post", async () => {
    const { shared, id } = await saved();
    const translator = fakeBodies();
    const { call, postBodies, kept } = setup(translator, shared);
    expect([...bodiesOf(postBodies, id).keys()]).toEqual(["en"]);
    const spentBefore = kept.length;
    const res = await ask(call, id, "nb"); // a visitor
    expect(res.status).toBe(200);
    expect(res.body.body).toEqual({ language: "nb", markdown: `[nb] ${TEXT}`, by: "ai", sourceHash: PostBodies.hashOf(TEXT) });
    expect(translator.asked).toEqual(["nb"]);
    expect([...bodiesOf(postBodies, id).keys()].sort()).toEqual(["en", "nb"]);
    const spent = kept.slice(spentBefore); // the visitor asked, the owner of the post pays
    expect(spent).toHaveLength(1);
    expect(spent[0]).toMatchObject({ userId: "pub", usage: { kind: "translate", feedId: id, status: "ok", applied: true } });
    // asked again: it is there, nothing is asked of the AI
    expect((await ask(call, id, "nb")).body.body.markdown).toBe(`[nb] ${TEXT}`);
    expect(translator.asked).toEqual(["nb"]);
    // the master language, and an entry the author wrote, come as they are
    expect((await ask(call, id, "en")).body.body.by).toBe("author");
    bodiesOf(postBodies, id).set("de", { language: "de", markdown: "Von Hand", by: "author" });
    expect((await ask(call, id, "de")).body.body.markdown).toBe("Von Hand");
    expect(translator.asked).toEqual(["nb"]);
  });

  it("makes it again when the master text was changed after it was made", async () => {
    const { shared, id } = await saved();
    bodiesOf(shared.postBodies, id).set("nb", { language: "nb", markdown: "Gammel tekst", by: "ai", sourceHash: PostBodies.hashOf("an older text") });
    const { call } = setup(fakeBodies(), shared);
    expect((await ask(call, id, "nb")).body.body.markdown).toBe(`[nb] ${TEXT}`);
  });

  it("is only for a post that is shown to whoever asks, and says what is wrong with what was asked", async () => {
    const { shared, id: post, before } = await saved();
    const make = async (extra: Record<string, unknown>, markdown?: string) => (await before.call("post", "/jigsaw-info", "pub").send({ ...info, ...extra, ...(markdown ? { markdown } : {}) })).body.item.id as string;
    const privatePost = await make({ visibility: "owner" }, TEXT);
    const hiddenPost = await make({ visibility: "hidden" }, TEXT);
    const notPost = await make({});
    const translator = fakeBodies();
    const { call } = setup(translator, shared);
    expect((await ask(call, privatePost, "nb")).status).toBe(404); // a private post is not shown to others
    expect((await ask(call, privatePost, "nb", "pub2")).status).toBe(404);
    expect((await ask(call, privatePost, "nb", "pub")).status).toBe(200); // its owner looks at it
    expect((await ask(call, hiddenPost, "nb", "pub")).status).toBe(404); // nobody
    expect((await ask(call, notPost, "nb")).status).toBe(404); // an information with no body
    expect((await ask(call, "nothere", "nb")).status).toBe(404);
    expect((await ask(call, post, "xx")).status).toBe(400);
    expect((await ask(call, post, undefined)).status).toBe(400);
    expect(translator.asked).toEqual(["nb"]); // only the owner's look was made
  });

  it("asks the AI once for several readers at once, and leaves a language that failed alone for a while", async () => {
    const { shared, id } = await saved();
    const translator = fakeBodies({ delayMs: 20 });
    const app = setup(translator, shared);
    const together = await Promise.all([ask(app.call, id, "sv"), ask(app.call, id, "sv"), ask(app.call, id, "sv")]);
    expect(together.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(translator.asked).toEqual(["sv"]);

    const failing = fakeBodies({ failFor: ["fi"] });
    const failApp = setup(failing, shared);
    expect((await ask(failApp.call, id, "fi")).status).toBe(502);
    expect((await ask(failApp.call, id, "fi")).status).toBe(503); // not asked again so soon
    expect(failing.asked).toEqual(["fi"]);

    const none = setup(fakeBodies({ unavailable: true }), shared);
    expect((await ask(none.call, id, "da")).status).toBe(503);
  });
});
