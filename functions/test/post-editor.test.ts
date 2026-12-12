import { describe, expect, it } from "vitest";
import { FEED_TEXT_MAX, FeedItems, FeedTexts, PartSizes, PostBodies } from "../src/models";

// What the editor of a post does with the text (`docs/info-posts-plan.md`, R1 and R2): the tile shows the beginning of the text as it is written (`ingressOf`), and the marks of the editor work on what is chosen
// (`wrapped`, `prefixed`) and are undone by the same press.

describe("the words of the tile of a post (PostBodies.ingressOf)", () => {
  it("is the text from the top as it is written, still Markdown: a link to a picture as its words, no images, cards or code", () => {
    const text = "# A *new* way\n\nYou pick a **picture**, [play it](picture:p1) and `run`.\n\n![an image](image:i1)\n\n::picture[p2]\n\n- one\n- two\n> quoted\n\n```\ncode here\n```\n1. first";
    expect(PostBodies.ingressOf(text, 600)).toBe("# A *new* way\n\nYou pick a **picture**, play it and `run`.\n\n- one\n- two\n> quoted\n\n1. first");
  });

  it("leaves a link to a web address as it is, and the lists of a welcome as lists", () => {
    expect(PostBodies.ingressOf("See [the site](https://example.com).\n\n* Press a picture.\n* Choose the pieces.", 600)).toBe("See [the site](https://example.com).\n\n* Press a picture.\n* Choose the pieces.");
  });

  it("leaves out a first heading that is the title, and nothing else", () => {
    expect(PostBodies.ingressOf("# The Title\n\nBody.", 600, "the title")).toBe("Body.");
    expect(PostBodies.ingressOf("# Other\n\nBody.", 600, "The title")).toBe("# Other\n\nBody.");
    expect(PostBodies.ingressOf("Body.\n\n# The title", 600, "The title")).toBe("Body.\n\n# The title"); // only the first line
  });

  it("is cut so no mark is left open, and nothing is cut that fits", () => {
    expect(PostBodies.ingressOf("one two\nthree four", 20)).toBe("one two\nthree four");
    expect(PostBodies.ingressOf("one **two**\nthree **four**", 20)).toBe("one **two**\nthree"); // (the line that crosses is cut at a word, without its marks)
    expect(PostBodies.ingressOf("", 10)).toBe("");
    expect(PostBodies.ingressOf("![x](image:i1)\n\n::picture[p1]", 10)).toBe("");
  });

  it("carries at most the letters it is given: the line that crosses is cut at a word without marks, and no heading is left as the last thing", () => {
    const long = Array.from({ length: 60 }, (_v, i) => `w${i + 1}`).join(" ");
    const cut = PostBodies.ingressOf(`# Head\n\nShort line.\n\n## Next\n\n**${long}**`, 600, "", 60);
    expect(cut.startsWith("# Head\n\nShort line.\n\n## Next\n\nw1 w2")).toBe(true);
    expect(cut).not.toContain("*");
    expect(cut.replace(/^#+ /gm, "").replace(/\s+/g, " ").length).toBeLessThanOrEqual(60); // (the marks are not counted)
    expect(PostBodies.ingressOf(`${long}\n\n## Last`, 600, "", 60).endsWith("## Last")).toBe(false);
    expect(PostBodies.ingressOf(`${"abcd ".repeat(10)}\n\n## Last\n\nbody`, 600, "", 50).endsWith("## Last")).toBe(false); // (a heading with nothing after it is dropped)
  });

  it("carries as many letters as the size of the tile has room for: 60, 85 or 100, and a tile of a smaller size cuts what was kept for the large one", () => {
    const long = Array.from({ length: 120 }, (_v, i) => `w${i + 1}`).join(" ");
    expect([PartSizes.ingressChars("small"), PartSizes.ingressChars("medium"), PartSizes.ingressChars("large")]).toEqual([60, 85, 100]);
    const kept = PostBodies.ingressOf(long, 600);
    expect(kept.length).toBeLessThanOrEqual(100);
    expect(kept.length).toBeGreaterThan(90);
    const medium = PostBodies.ingressOf(kept, 600, "", PartSizes.ingressChars("medium"));
    const small = PostBodies.ingressOf(kept, 600, "", PartSizes.ingressChars("small"));
    expect(medium.length).toBeLessThanOrEqual(85);
    expect(medium.length).toBeGreaterThan(75);
    expect(small.length).toBeLessThanOrEqual(60);
    expect(small.length).toBeGreaterThan(50);
    expect(kept.startsWith(medium) && medium.startsWith(small)).toBe(true);
  });

  it("cuts a first line that is longer than the room at a word, without its marks", () => {
    expect(PostBodies.ingressOf("one **two** three four", 12)).toBe("one two");
    expect(PostBodies.ingressOf("abcdefghijklmnop", 5)).toBe("abcde"); // no space to cut at
  });
});

describe("the marks round words (PostBodies.wrapped)", () => {
  it("puts marks round what is chosen, with the choice kept", () => {
    expect(PostBodies.wrapped("make bold now", 5, 9, "**", "text")).toEqual({ text: "make **bold** now", start: 7, end: 11 });
  });

  it("puts marks round a word to write over when nothing is chosen", () => {
    expect(PostBodies.wrapped("a b", 2, 2, "_", "text")).toEqual({ text: "a _text_b", start: 3, end: 7 });
  });

  it("takes the marks away with the same press: outside the choice, or the first and last of it", () => {
    expect(PostBodies.wrapped("make **bold** now", 7, 11, "**", "text")).toEqual({ text: "make bold now", start: 5, end: 9 });
    expect(PostBodies.wrapped("make **bold** now", 5, 13, "**", "text")).toEqual({ text: "make bold now", start: 5, end: 9 });
    const once = PostBodies.wrapped("word", 0, 4, "`", "x");
    expect(PostBodies.wrapped(once.text, once.start, once.end, "`", "x").text).toBe("word");
  });

  it("is safe at the edges (a choice that is backwards or outside the text)", () => {
    expect(PostBodies.wrapped("abc", 3, 0, "**", "x").text).toBe("**abc**");
    expect(PostBodies.wrapped("", -4, 9, "**", "x")).toEqual({ text: "**x**", start: 2, end: 3 });
  });
});

describe("the link to another site (PostBodies.webLink)", () => {
  it("makes [words](address) from an address that starts with https:// or http://, with the address as the words when there are none", () => {
    expect(PostBodies.webLink("https://example.com/a?b=1", "our site")).toBe("[our site](https://example.com/a?b=1)");
    expect(PostBodies.webLink("  http://example.com  ")).toBe("[http://example.com](http://example.com)");
    expect(PostBodies.webLink("https://example.com", "a [b]\nc")).toBe("[a b c](https://example.com)");
  });

  it("refuses what is not a web address: another scheme, a space or a bracket in it, nothing", () => {
    for (const bad of ["", "example.com", "javascript:alert(1)", "ftp://x.org", "https://a b", "https://a)(b", "/play/list", "https://"]) expect(PostBodies.webLink(bad, "x"), bad).toBeNull();
  });
});

describe("the marks at the start of a line (PostBodies.prefixed)", () => {
  it("marks the line the cursor is on, or every line the choice touches", () => {
    expect(PostBodies.prefixed("one\ntwo\nthree", 5, 5, "# ")).toEqual({ text: "one\n# two\nthree", start: 4, end: 9 });
    expect(PostBodies.prefixed("one\ntwo\nthree", 1, 6, "- ").text).toBe("- one\n- two\nthree");
  });

  it("does not touch the line after a choice that ends at the end of a line, and leaves blank lines alone", () => {
    expect(PostBodies.prefixed("one\ntwo\nthree", 0, 4, "- ").text).toBe("- one\ntwo\nthree");
    expect(PostBodies.prefixed("one\n\ntwo", 0, 8, "> ").text).toBe("> one\n\n> two");
  });

  it("counts a numbered list, and takes the marks away with the same press", () => {
    const list = PostBodies.prefixed("one\ntwo\nthree", 0, 13, "1. ");
    expect(list.text).toBe("1. one\n2. two\n3. three");
    expect(PostBodies.prefixed(list.text, list.start, list.end, "1. ").text).toBe("one\ntwo\nthree");
    const quote = PostBodies.prefixed("one\ntwo", 0, 7, "> ");
    expect(PostBodies.prefixed(quote.text, quote.start, quote.end, "> ").text).toBe("one\ntwo");
  });

  it("puts another block mark in place of the one a line has", () => {
    expect(PostBodies.prefixed("- one\n- two", 0, 11, "# ").text).toBe("# one\n# two");
    expect(PostBodies.prefixed("## one", 0, 0, "# ").text).toBe("# one");
    expect(PostBodies.prefixed("1. one", 0, 0, "- ").text).toBe("- one");
  });

  it("works on an empty text and on the last line", () => {
    expect(PostBodies.prefixed("", 0, 0, "- ").text).toBe("");
    expect(PostBodies.prefixed("a\nb", 3, 3, "- ")).toEqual({ text: "a\n- b", start: 2, end: 5 });
  });
});

describe("the tile of a post is made from its text (FeedItems.edited)", () => {
  const body = { masterLanguage: "en", title: "How a puzzle is made", markdown: "# How a puzzle is made\n\nYou pick a **picture** and the cut is made for you." };

  it("takes the words of the tile from the beginning of the text, whatever short text is sent", () => {
    const item = FeedItems.edited(null, "info", { ...body, text: "an old short text" }, "me", 1000);
    expect(item.hasBody).toBe(true);
    expect(FeedTexts.entryOf(item.texts, "en")?.text).toBe("You pick a **picture** and the cut is made for you.");
  });

  it("cuts the words of the tile to the longest a tile keeps", () => {
    const long = Array.from({ length: 400 }, (_, i) => `word${i}`).join(" ");
    const item = FeedItems.edited(null, "info", { ...body, markdown: long }, "me", 1000);
    expect(FeedTexts.entryOf(item.texts, "en")?.text?.length).toBeLessThanOrEqual(FEED_TEXT_MAX);
  });

  it("leaves the words of the tile as they were when a save sends no text, and takes them from a short text for an information that is no post", () => {
    const made = FeedItems.edited(null, "info", body, "me", 1000);
    const again = FeedItems.edited(made, "info", { masterLanguage: "en", title: "A new title" }, "me", 2000);
    expect(again.hasBody).toBe(true);
    expect(FeedTexts.entryOf(again.texts, "en")?.text).toBe("You pick a **picture** and the cut is made for you.");
    const plain = FeedItems.edited(null, "info", { masterLanguage: "en", title: "Old", text: "A plain information." }, "me", 1000);
    expect(plain.hasBody).toBeUndefined();
    expect(FeedTexts.entryOf(plain.texts, "en")?.text).toBe("A plain information.");
  });

  it("does not take a short text from the text of an offer or a package", () => {
    const offer = FeedItems.edited(null, "offer", { masterLanguage: "en", title: "Autumn", text: "Ten percent.", markdown: "# Not used" }, "me", 1000);
    expect(FeedTexts.entryOf(offer.texts, "en")?.text).toBe("Ten percent.");
  });
});

describe("the words of a tile and the marks of the text", () => {
  it("leave out italics with underscores and stars, but keep an underscore inside a word", () => {
    expect(PostBodies.ingressOf("hva skal vi _jeg tror vi må dra til_ Berlin *og* London snake_case", 10)).toBe("hva skal"); // (a line cut for room has no marks)
    expect(PostBodies.ingressOf("_jeg tror vi må dra til _ Berlin", 600)).toBe("_jeg tror vi må dra til _ Berlin");
  });
});

describe("the table mark and the heading marks", () => {
  it("puts a table of two columns after the line that is chosen, as a block, with the first word of its head chosen", () => {
    const made = PostBodies.tabled("Some words", 0, 4, "Heading", "Text");
    expect(made.text).toBe("Some words\n\n| Heading | Heading |\n| --- | --- |\n| Text | Text |");
    expect(made.text.slice(made.start, made.end)).toBe("Heading");
    expect(PostBodies.tabled("", 0, 0, "H", "T").text).toBe("| H | H |\n| --- | --- |\n| T | T |");
    expect(PostBodies.tabled("a\n\nb", 0, 0, "H", "T").text).toBe("a\n\n| H | H |\n| --- | --- |\n| T | T |\n\nb");
  });

  it("change the level of a heading, and take it away with the same press", () => {
    const h2 = PostBodies.prefixed("A line", 0, 0, "## ");
    expect(h2.text).toBe("## A line");
    expect(PostBodies.prefixed(h2.text, 0, 0, "#### ").text).toBe("#### A line");
    expect(PostBodies.prefixed("# A line", 0, 0, "# ").text).toBe("A line");
    expect(PostBodies.prefixed("### A line", 0, 0, "# ").text).toBe("# A line");
  });

  it("stay a table on the tile, as it is written", () => {
    expect(PostBodies.ingressOf("Before\n\n| Name | Age |\n| --- | ---: |\n| Ann | 30 |\n\nAfter", 600)).toBe("Before\n\n| Name | Age |\n| --- | ---: |\n| Ann | 30 |\n\nAfter");
  });
});

describe("the size and place of an image on the tile and in the references", () => {
  it("leave no {words} behind on the tile, and the image is still found", () => {
    expect(PostBodies.ingressOf("Before ![x](image:abc){small left} after", 600)).toBe("Before  after");
    expect(PostBodies.references("![x](image:abc){small left}").images).toEqual(["abc"]);
  });

  it("strikes through with ~~ and takes it away again", () => {
    expect(PostBodies.wrapped("a b", 2, 3, "~~", "strikethrough").text).toBe("a ~~b~~");
    expect(PostBodies.wrapped("a ~~b~~", 4, 5, "~~", "strikethrough").text).toBe("a b");
  });
});

describe("finding and changing an image or a card in the text (PostBodies.markAt, markLooked)", () => {
  const text = "Before ![a boat](image:abc){small left} and ![](image:def) after";

  it("finds the mark the cursor is on, or that is chosen, with its size and place; none elsewhere", () => {
    expect(PostBodies.markAt(text, 10, 10)).toEqual({ kind: "image", start: 7, end: 39, id: "abc", size: "small", place: "left" });
    expect(PostBodies.markAt(text, 7, 39)?.id).toBe("abc"); // all of it chosen
    expect(PostBodies.markAt(text, 39, 39)?.id).toBe("abc"); // just after it
    expect(PostBodies.markAt(text, 50, 50)).toEqual({ kind: "image", start: 44, end: 58, id: "def", size: "", place: "" });
    expect(PostBodies.markAt(text, 0, 3)).toBeNull();
    expect(PostBodies.markAt("no image here", 2, 2)).toBeNull();
  });

  it("writes the size and place after the mark, keeps its words, and takes them away when both are empty", () => {
    const a = PostBodies.markLooked(text, 44, 58, "large", "center");
    expect(a.text).toBe("Before ![a boat](image:abc){small left} and ![](image:def){large center} after");
    expect(a.text.slice(a.start, a.end)).toBe("![](image:def){large center}");
    const b = PostBodies.markLooked(a.text, a.start, a.end, "", "right");
    expect(b.text.slice(b.start, b.end)).toBe("![](image:def){right}");
    const c = PostBodies.markLooked(text, 7, 39, "", "");
    expect(c.text).toBe("Before ![a boat](image:abc) and ![](image:def) after");
  });
});

describe("a card in the text (PostBodies.markAt, markLooked)", () => {
  const text = "Intro.\n\n::picture[pic1]{small}\n\n[Summer](package:pk1)\n\n| ::picture[pic2] | [Boat](picture:pic3){large} |\n\nA [link](picture:inline) in a line.";

  it("is found when the cursor or the choice touches a line that is only a card, also in a cell of a table, with its width", () => {
    expect(PostBodies.markAt(text, 12, 12)).toEqual({ kind: "card", start: 8, end: 30, id: "pic1", size: "small", place: "" });
    expect(PostBodies.markAt(text, 8, 30)?.id).toBe("pic1");
    expect(PostBodies.markAt(text, 40, 40)).toMatchObject({ kind: "card", id: "pk1", size: "" });
    const cell = text.indexOf("::picture[pic2]");
    expect(PostBodies.markAt(text, cell + 3, cell + 3)).toMatchObject({ kind: "card", id: "pic2", size: "" });
    const second = text.indexOf("[Boat]");
    expect(PostBodies.markAt(text, second + 2, second + 2)).toMatchObject({ kind: "card", id: "pic3", size: "large" });
    expect(PostBodies.markAt("::picture[pic9]{medium right}", 3, 3)).toMatchObject({ kind: "card", size: "medium", place: "right" });
    expect(PostBodies.markAt(text, 0, 3)).toBeNull();
    const inline = text.indexOf("[link]");
    expect(PostBodies.markAt(text, inline + 2, inline + 2)).toBeNull(); // a link in the middle of a line is no card
  });

  it("is given another width by writing the {…} again, and the width is taken away by an empty one", () => {
    const at = PostBodies.markAt(text, 12, 12)!;
    const medium = PostBodies.markLooked(text, at.start, at.end, "medium", "");
    expect(medium.text.slice(medium.start, medium.end)).toBe("::picture[pic1]{medium}");
    const placed = PostBodies.markLooked(text, at.start, at.end, "small", "center");
    expect(placed.text.slice(placed.start, placed.end)).toBe("::picture[pic1]{small center}");
    const none = PostBodies.markLooked(medium.text, medium.start, medium.end, "", "");
    expect(none.text.slice(none.start, none.end)).toBe("::picture[pic1]");
    const pk = PostBodies.markAt(text, 40, 40)!;
    expect(PostBodies.markLooked(text, pk.start, pk.end, "small", "").text).toContain("[Summer](package:pk1){small}");
  });
});
