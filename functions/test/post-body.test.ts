import { describe, expect, it } from "vitest";
import { FeedItems, FeedTexts, JIGSAW_LANGUAGES, POST_BODY_MAX, PostBodies, REASONS, fingerprint } from "../src/models";

// The body of a post: its rules on the model (`post-body.ts`), and that adding it left what was there as it was.

const ALL = JIGSAW_LANGUAGES.map((l) => l.code);

describe("the fingerprint", () => {
  /** the loop that was in `FeedTexts.hashOf` before it was shared: the AI entries that are kept today carry hashes made by it */
  const earlier = (text: string): string => {
    let h = 0x811c9dc5;
    for (const ch of text) {
      h ^= ch.charCodeAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16);
  };

  it("gives what it always gave, so no tile is seen as changed", () => {
    for (const text of ["", "a", "Welcome", "Æøå – 日本語 \u{1F9E9}", JSON.stringify(["Welcome", "Press a picture.", ""])]) expect(fingerprint(text)).toBe(earlier(text));
    const words = { title: "Welcome", text: "Press a picture.", label: "-20 %" };
    expect(FeedTexts.hashOf(words)).toBe(earlier(JSON.stringify([words.title, words.text, words.label])));
    expect(FeedTexts.hashOf({ title: "Only a title" })).toBe(earlier(JSON.stringify(["Only a title", "", ""])));
  });

  it("tells one text from another", () => {
    expect(PostBodies.hashOf("one")).not.toBe(PostBodies.hashOf("two"));
    expect(PostBodies.hashOf("one")).toBe(PostBodies.hashOf("one"));
  });
});

describe("the rule of a body", () => {
  it("is a text of at most POST_BODY_MAX characters, said in the reason of the list", () => {
    expect(PostBodies.error("A short post.")).toBe("");
    expect(PostBodies.error("x".repeat(POST_BODY_MAX))).toBe("");
    expect(PostBodies.error(`  ${"x".repeat(POST_BODY_MAX)}  `)).toBe(""); // what is trimmed away does not count
    expect(PostBodies.error("x".repeat(POST_BODY_MAX + 1))).toBe(REASONS.postBodyLong.replace("{{max}}", String(POST_BODY_MAX)));
    expect(PostBodies.error(42)).not.toBe("");
    expect(PostBodies.error(null)).not.toBe("");
  });

  it("is checked by the tile rules only when a text is sent", () => {
    expect(FeedItems.bodyError(undefined)).toBe("");
    expect(FeedItems.bodyError("fine")).toBe("");
    expect(FeedItems.bodyError("x".repeat(POST_BODY_MAX + 1))).not.toBe("");
  });
});

describe("the bodies as they are kept", () => {
  it("are only the known fields, one for each language, trimmed and cut, and an empty one is none", () => {
    const read = PostBodies.read([
      { language: "en", markdown: "  # Hello  ", by: "author", extra: "x", sourceHash: "ignored for the author" },
      { language: "nb", markdown: "Hei", by: "ai", sourceHash: "abc" },
      { language: "nb", markdown: "A second nb", by: "author" },
      { language: "xx", markdown: "not a language" },
      { language: "de", markdown: "   " },
      { language: "fr", markdown: "x".repeat(POST_BODY_MAX + 50) },
      null,
    ]);
    expect(read.map((b) => b.language)).toEqual(["en", "nb", "fr"]);
    expect(read[0]).toEqual({ language: "en", markdown: "# Hello", by: "author" });
    expect(read[1]).toEqual({ language: "nb", markdown: "Hei", by: "ai", sourceHash: "abc" });
    expect(read[2].markdown).toHaveLength(POST_BODY_MAX);
    expect(PostBodies.read("not a list")).toEqual([]);
  });

  it("show the language of the reader, else the master's, whole (never mixed)", () => {
    const bodies = PostBodies.read([
      { language: "en", markdown: "English", by: "author" },
      { language: "nb", markdown: "Norsk", by: "ai" },
    ]);
    expect(PostBodies.pick(bodies, "nb", "en")?.markdown).toBe("Norsk");
    expect(PostBodies.pick(bodies, "de", "en")?.markdown).toBe("English");
    expect(PostBodies.pick([], "de", "en")).toBeUndefined();
  });

  it("say which languages are out of date: those with none, and those the AI made from other master words", () => {
    const master = "The master text";
    const bodies = PostBodies.read([
      { language: "en", markdown: master, by: "author" },
      { language: "nb", markdown: "Norsk", by: "ai", sourceHash: PostBodies.hashOf(master) }, // made from this text
      { language: "de", markdown: "Deutsch", by: "ai", sourceHash: PostBodies.hashOf("an older text") },
      { language: "fr", markdown: "Français, corrected by hand", by: "author" }, // the author's own is never out of date
    ]);
    expect(PostBodies.outOfDate(bodies, "en", ALL)).toEqual(ALL.filter((l) => l !== "en" && l !== "nb" && l !== "fr"));
    expect(PostBodies.outOfDate(bodies, "en", ["nb", "fr"])).toEqual([]);
    expect(PostBodies.outOfDate(bodies, "en", ["de"])).toEqual(["de"]);
    expect(PostBodies.outOfDate([], "en", ALL)).toEqual([]); // no master body: nothing to make them from
  });
});

describe("what a body refers to", () => {
  it("is the images, pictures, packages and posts it names, each once, in the order they come", () => {
    const text = [
      "# A post",
      "![The first](image:img1) and again ![The first](image:img1) and ![second](image:img_2)",
      "See [this puzzle](picture:pic-1), [that one](picture:pic-2), [this puzzle again](picture:pic-1).",
      "A [package](package:pk1) and an [older post](post:p0).",
      "::picture[pic-3]",
      "::picture[pic-1]",
      "A normal [link](https://example.com) and [a page](/play/list) refer to nothing here.",
    ].join("\n\n");
    expect(PostBodies.references(text)).toEqual({ images: ["img1", "img_2"], pictures: ["pic-1", "pic-2", "pic-3"], packages: ["pk1"], posts: ["p0"] });
  });

  it("is nothing in code, and an image is not a link to a picture", () => {
    const text = ["`[x](picture:inline)` and `![y](image:inline)`", "```", "[z](picture:fenced)", "::picture[fenced2]", "```", "![an image](image:real)", "![not a picture](picture:p9)"].join("\n");
    expect(PostBodies.references(text)).toEqual({ images: ["real"], pictures: [], packages: [], posts: [] });
  });

  it("ignores what is not an id", () => {
    expect(PostBodies.references("[a](picture:)[b](picture:has space)[c](picture:ok)")).toEqual({ images: [], pictures: ["ok"], packages: [], posts: [] });
    expect(PostBodies.references("a ::picture[id] in the middle of a line is not an embed")).toEqual({ images: [], pictures: [], packages: [], posts: [] });
  });
});

describe("a tile that is not a post is as it was", () => {
  const raw = { id: "t1", kind: "info", masterLanguage: "en", texts: [{ language: "en", title: "Welcome", text: "Press a picture.", by: "author" }], route: "/play/list" };

  it("keeps no hasBody, in what is stored, and sends none", () => {
    const data = FeedItems.stored(raw)!;
    expect("hasBody" in data).toBe(false);
    expect("hasBody" in FeedItems.publicOf(data)).toBe(false);
    expect(FeedItems.stored({ ...raw, hasBody: false })).toEqual(data);
  });

  it("is a post only when the service says so, and only an information is", () => {
    expect(FeedItems.stored({ ...raw, hasBody: true })?.hasBody).toBe(true);
    expect(FeedItems.publicOf(FeedItems.stored({ ...raw, hasBody: true })!).hasBody).toBe(true);
    expect(FeedItems.stored({ ...raw, kind: "offer", hasBody: true })).not.toHaveProperty("hasBody");
    expect(FeedItems.stored({ ...raw, kind: "package", hasBody: true })).not.toHaveProperty("hasBody");
  });

  it("is not made a post by what an author sends, but by its text", () => {
    const send = { masterLanguage: "en", title: "Welcome", text: "Press a picture." };
    const made = (extra: Record<string, unknown>, before: ReturnType<typeof FeedItems.stored> = null) => FeedItems.edited(before, "info", { ...send, ...extra }, "pub", 1);
    expect(made({ hasBody: true })).not.toHaveProperty("hasBody");
    expect(made({ markdown: "Some text" }).hasBody).toBe(true);
    expect(made({ markdown: "   " })).not.toHaveProperty("hasBody");
    const post = made({ markdown: "Some text" });
    expect(FeedItems.edited(post, "info", send, "pub", 2).hasBody).toBe(true); // a save that sends no text leaves the body
    expect(FeedItems.edited(post, "info", { ...send, markdown: "" }, "pub", 2)).not.toHaveProperty("hasBody"); // an empty text takes it away
    expect(FeedItems.edited(null, "offer", { ...send, label: "-20 %", route: "/x", markdown: "Some text" }, "pub", 1)).not.toHaveProperty("hasBody");
  });
});
