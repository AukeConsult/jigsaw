import { describe, expect, it } from "vitest";
import { MarkdownContext, renderMarkdown } from "../../frontend/src/app/core/markdown";
import { PostBodies } from "../src/models";

// Step 4 of the posts (`docs/info-posts-plan.md`): the renderer draws what only a post may say (images that belong to the post, links by id, a picture card) when it is given a context. **Without one it draws as it
// always did**, so the guides do not change; and what the text says is escaped either way.

const context: MarkdownContext = {
  imageSrc: (id) => `/jigsaw/api/jigsaw-feed/p1/images/${id}`,
  pageOf: (kind, id) => `/play/${kind === "picture" ? "round" : kind}/${id}`,
  thumbOf: (id) => `/jigsaw/api/jigsaw-image/${id}/thumb`,
  playLabel: "Play it",
  packageLabel: "Open it",
};

describe("a guide (no context)", () => {
  it("draws the words of a tile: a bullet list and a line, with nothing of the marks left", () => {
    const html = renderMarkdown("Enjoy my jigsaws.\n\n* Press a picture on the home page.\n* Choose the number of pieces.\n* Drag the pieces to where they belong.");
    expect(html).toBe("<p>Enjoy my jigsaws.</p><ul><li>Press a picture on the home page.</li><li>Choose the number of pieces.</li><li>Drag the pieces to where they belong.</li></ul>");
  });

  it("draws an icon of the app where it says one, and nothing else by that way", () => {
    expect(renderMarkdown("- :bi-funnel: **Filter**")).toBe('<ul><li><i class="bi bi-funnel" aria-hidden="true"></i> <strong>Filter</strong></li></ul>');
    expect(renderMarkdown(':bi-x" onload="y: :smile: `:bi-map:`')).toBe("<p>:bi-x&quot; onload=&quot;y: :smile: <code>:bi-map:</code></p>");
  });

  const guide = "# Title\n\nA *plain* paragraph with **bold**, `code` and [a page](/play/info/help).\n\n- one\n- two\n\n![alt](image:abc) and [x](picture:abc)\n\n::picture[abc]\n";

  it("is drawn as it always was: the names of a post mean nothing, an image is its words, a link to one is its label", () => {
    const html = renderMarkdown(guide);
    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain('<a href="/play/info/help">a page</a>');
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<a href=\"/play/round");
    expect(html).toContain("<p>!alt and x</p>"); // as before: a link to a place the guide may not name is its label
    expect(html).toContain("<p>::picture[abc]</p>");
    expect(html).toContain("<li>one</li>");
  });
});

describe("a post (with a context)", () => {
  it("draws an image that belongs to the post, with its words as the alt text", () => {
    const html = renderMarkdown("A line ![A red **thing**](image:Ab_-9) goes on.", context);
    expect(html).toContain('<img class="img-fluid rounded my-2" src="/jigsaw/api/jigsaw-feed/p1/images/Ab_-9" alt="A red **thing**" decoding="async">'); // the alt text is not drawn again as bold
    expect(html).toContain("A line ");
    expect(html).toContain(" goes on.");
  });

  it("leads a link by id to the page of a picture, a package or a post", () => {
    expect(renderMarkdown("See [Play this](picture:Pic-1) now", context)).toBe('<p>See <a href="/play/round/Pic-1">Play this</a> now</p>');
    expect(renderMarkdown("Our [package](package:pk_2)", context)).toBe('<p>Our <a href="/play/package/pk_2">package</a></p>');
    expect(renderMarkdown("[More](post:t3)", context)).toBe('<p><a href="/play/post/t3">More</a></p>');
  });

  it("draws a line ::picture[ID] as a card: the small picture and a button that leads to it; not in the middle of a line", () => {
    const html = renderMarkdown("Before.\n\n::picture[Pic-1]\n\nAfter.", context);
    expect(html).toBe('<p>Before.</p><a class="card my-3 text-decoration-none" href="/play/round/Pic-1"><img class="card-img-top" src="/jigsaw/api/jigsaw-image/Pic-1/thumb" alt="" decoding="async"><div class="card-body"><span class="btn btn-primary">Play it</span></div></a><p>After.</p>');
    expect(renderMarkdown("Text ::picture[Pic-1] more", context)).not.toContain("card");
  });

  it("closes a list before a card, and keeps drawing the rest as a guide is", () => {
    const html = renderMarkdown("- one\n- two\n::picture[a]\n\n## Heading with [link](https://example.com)", context);
    expect(html).toContain("<ul><li>one</li><li>two</li></ul><a class=\"card");
    expect(html).toContain('<h2>Heading with <a href="https://example.com">link</a></h2>');
  });

  it("draws an image in a list item and a heading", () => {
    expect(renderMarkdown("- ![a](image:x1)", context)).toContain('<li><img class="img-fluid rounded my-2" src="/jigsaw/api/jigsaw-feed/p1/images/x1" alt="a" decoding="async"></li>');
    expect(renderMarkdown("# ![a](image:x1)", context)).toContain("<h1><img");
  });

  it("does not draw what is not a plain id, or a kind that is not known: a link is its label, an image its words", () => {
    for (const md of ["[x](picture:a/b)", "[x](picture:a b)", "[x](picture:)", "[x](other:abc)", "[x](javascript:alert(1))", "[x](image:abc)", "[x](picture:" + "a".repeat(129) + ")"]) {
      const html = renderMarkdown(md, context);
      expect(html, md).not.toContain("<a ");
    }
    for (const md of ["![x](image:a/b)", "![x](image:)", "![x](https://example.com/a.png)", "![x](picture:abc)"]) {
      expect(renderMarkdown(md, context), md).not.toContain("<img");
    }
    expect(renderMarkdown("::picture[a/b]", context)).not.toContain("card");
    expect(renderMarkdown("::picture[]", context)).not.toContain("card");
  });

  it("escapes everything the text says, the alt text and the words of the button included", () => {
    const html = renderMarkdown('![" onerror="alert(1)](image:x1)\n\n<script>alert(1)</script> [<b>x</b>](post:t1)\n\n::picture[a]', { ...context, playLabel: '<i>"Play"</i>' });
    expect(html).not.toMatch(/<script|<b>|<i>/);
    expect(html).not.toContain('alt="" onerror'); // the quote in the alt text did not end the attribute
    expect(html).toContain("&quot; onerror=&quot;alert(1)");
    expect(html).toContain("&lt;i&gt;&quot;Play&quot;&lt;/i&gt;");
  });

  it("escapes an address the context gives", () => {
    const html = renderMarkdown("![a](image:x1) [b](post:t1)", { ...context, imageSrc: (id) => `/i?a=1&b="${id}"`, pageOf: () => '/p?"x"' });
    expect(html).toContain('src="/i?a=1&amp;b=&quot;x1&quot;"');
    expect(html).toContain('href="/p?&quot;x&quot;"');
  });

  it("keeps the ordinary links, code and fences as they are", () => {
    const html = renderMarkdown("[web](https://example.com) [mail](mailto:a@b.c) [top](#top) [no](ftp://x) `![a](image:x1)`\n\n```\n::picture[a]\n![a](image:x1)\n```", context);
    expect(html).toContain('<a href="https://example.com">web</a>');
    expect(html).toContain('<a href="#top">top</a>');
    expect(html).not.toContain('<a href="ftp');
    expect(html).toContain("<code>![a](image:x1)</code>"); // code is code: nothing in it is drawn
    expect(html).toContain("<pre><code>::picture[a]\n![a](image:x1)</code></pre>");
    expect(html).not.toContain("<img");
  });

  it("draws every image and link that PostBodies.references names", () => {
    const md = "![a](image:i1) ![b](image:i2) [p](picture:p1) [q](package:k1) [r](post:t1)\n\n::picture[p2]\n";
    const refs = PostBodies.references(md);
    const html = renderMarkdown(md, context);
    for (const id of refs.images) expect(html, id).toContain(`/images/${id}"`);
    for (const id of refs.pictures) expect(html, id).toContain(`/play/round/${id}"`);
    for (const id of refs.packages) expect(html, id).toContain(`/play/package/${id}"`);
    for (const id of refs.posts) expect(html, id).toContain(`/play/post/${id}"`);
    expect(refs.images.length + refs.pictures.length + refs.packages.length + refs.posts.length).toBe(6);
  });
});

describe("italics", () => {
  it("are written with stars or underscores (the editor's bar writes underscores), but not inside a word", () => {
    expect(renderMarkdown("a *star* word")).toBe("<p>a <em>star</em> word</p>");
    expect(renderMarkdown("_jeg tror vi må dra til_")).toBe("<p><em>jeg tror vi må dra til</em></p>");
    expect(renderMarkdown("so _this_, and (_that_).")).toBe("<p>so <em>this</em>, and (<em>that</em>).</p>");
    expect(renderMarkdown("a snake_case_name stays")).toBe("<p>a snake_case_name stays</p>");
    expect(renderMarkdown("**bold** and _it_")).toBe("<p><strong>bold</strong> and <em>it</em></p>");
  });
});

describe("quotes", () => {
  it("are lines that start with > (the editor's bar writes them): one block, the words drawn as a line is", () => {
    expect(renderMarkdown("> a *quoted* line\n> and more")).toBe("<blockquote><p>a <em>quoted</em> line and more</p></blockquote>");
    expect(renderMarkdown("before\n> quoted\nafter")).toBe("<p>before</p><blockquote><p>quoted</p></blockquote><p>after</p>");
    expect(renderMarkdown("```\n> in code\n```")).toBe("<pre><code>&gt; in code</code></pre>");
  });
});

describe("tables", () => {
  const table = "| Name | Age |\n| --- | ---: |\n| Ann | 30 |\n| Bo | 4 |";

  it("are a head, a line of dashes and rows: Bootstrap's classes, the way a column is set from the dashes", () => {
    const html = renderMarkdown(table);
    expect(html).toContain('<div class="table-responsive"><table class="table table-sm table-bordered">');
    expect(html).toContain("<thead><tr><th>Name</th><th class=\"text-end\">Age</th></tr></thead>");
    expect(html).toContain("<tr><td>Ann</td><td class=\"text-end\">30</td></tr><tr><td>Bo</td><td class=\"text-end\">4</td></tr>");
    expect(renderMarkdown("| a | b |\n|:-:|:--|\n| 1 | 2 |")).toContain('<th class="text-center">a</th><th>b</th>');
  });

  it("draw the words in a cell as a line is, fill a short row and cut a long one, and take \\| as a bar", () => {
    const html = renderMarkdown("| a | b |\n| - - | --- |\n".replace("- -", "---") + "| **x** | [l](https://example.com) |\n| only |\n| 1 | 2 | 3 |\n| p \\| q | _i_ |");
    expect(html).toContain("<td><strong>x</strong></td><td><a href=\"https://example.com\">l</a></td>");
    expect(html).toContain("<tr><td>only</td><td></td></tr>");
    expect(html).toContain("<tr><td>1</td><td>2</td></tr>");
    expect(html).toContain("<td>p | q</td><td><em>i</em></td>");
  });

  it("are escaped like all the text, stop at a blank line, and need the line of dashes (a line with a bar is else a paragraph)", () => {
    expect(renderMarkdown("| <b> | b |\n| --- | --- |\n| 1 | 2 |")).toContain("<th>&lt;b&gt;</th>");
    expect(renderMarkdown(`${table}\n\nafter`)).toMatch(/<\/table><\/div><p>after<\/p>$/);
    expect(renderMarkdown("a | b\nc | d")).toBe("<p>a | b c | d</p>");
    expect(renderMarkdown("```\n" + table + "\n```")).toContain("<pre><code>");
  });
});

describe("the four heading levels", () => {
  it("are # to ####", () => {
    expect(renderMarkdown("# a\n\n## b\n\n### c\n\n#### d")).toBe("<h1>a</h1><h2>b</h2><h3>c</h3><h4>d</h4>");
  });
});

describe("a link to a picture on a line of its own", () => {
  const context = { imageSrc: (i: string) => `/img/${i}`, pageOf: (k: string, i: string) => `/play/${k === "picture" ? "round" : k}/${i}`, thumbOf: (i: string) => `/thumb/${i}`, playLabel: "Play it", packageLabel: "Open it" };

  it("is shown as the picture, with its words on it, and leads to the round as a tile of the home page does", () => {
    const html = renderMarkdown("Before.\n\n[Friends in a kayak <3](picture:Pic-1)\n\nAfter.", context);
    expect(html).toContain('<a class="card my-3 text-decoration-none" href="/play/round/Pic-1"><img class="card-img-top" src="/thumb/Pic-1"');
    expect(html).toContain('<p class="card-text text-body">Friends in a kayak &lt;3</p><span class="btn btn-primary">Play it</span>');
  });

  it("is a link as before in the middle of a line, and in a guide (no context)", () => {
    expect(renderMarkdown("See [it](picture:Pic-1) now", context)).toContain('<a href="/play/round/Pic-1">it</a>');
    expect(renderMarkdown("[it](picture:Pic-1)")).not.toContain("card");
  });
});

describe("a picture alone in a cell of a table", () => {
  const context = { imageSrc: (i: string) => `/img/${i}`, pageOf: (k: string, i: string) => `/play/${k === "picture" ? "round" : k}/${i}`, thumbOf: (i: string) => `/thumb/${i}`, playLabel: "Play it", packageLabel: "Open it" };

  it("is drawn as a card, whether it is written ::picture[ID] or as a link; words round it make an ordinary cell", () => {
    const html = renderMarkdown("| A | B |\n| --- | --- |\n| ::picture[p1] | [Our boat](picture:p2) |\n| see ::picture[p3] | text |", context);
    expect(html).toContain('<td><a class="card my-3 text-decoration-none" href="/play/round/p1">');
    expect(html).toContain('<td><a class="card my-3 text-decoration-none" href="/play/round/p2"><img class="card-img-top" src="/thumb/p2" alt="" decoding="async"><div class="card-body"><p class="card-text text-body">Our boat</p>');
    expect(html).toContain("<td>see ::picture[p3]</td>");
    expect(renderMarkdown("| A |\n| --- |\n| ::picture[p1] |")).toContain("<td>::picture[p1]</td>"); // a guide has no cards
  });
});

describe("a package alone on a line or in a cell", () => {
  const context = { imageSrc: (i: string) => `/img/${i}`, pageOf: (k: string, i: string) => `/play/${k === "picture" ? "round" : k}/${i}`, thumbOf: (i: string) => `/thumb/${i}`, playLabel: "Play it", packageLabel: "Open it" };

  it("is drawn as a card with its name and a button, and is a link in the middle of a line", () => {
    const html = renderMarkdown("[Summer <pack>](package:pk_1)", context);
    expect(html).toContain('<a class="card my-3 text-decoration-none" href="/play/package/pk_1">');
    expect(html).toContain('<p class="card-text text-body fw-semibold mb-2">Summer &lt;pack&gt;</p><span class="btn btn-primary">Open it</span>');
    expect(renderMarkdown("| A |\n| --- |\n| [Pack](package:pk_1) |", context)).toContain('<td><a class="card');
    expect(renderMarkdown("See [Pack](package:pk_1) now", context)).toBe('<p>See <a href="/play/package/pk_1">Pack</a> now</p>');
    expect(renderMarkdown("[Pack](package:pk_1)")).not.toContain("card");
  });
});

describe("strikethrough, and the size and place of an image", () => {
  it("draws ~~words~~ struck through, and keeps an image's words from being drawn again", () => {
    expect(renderMarkdown("A ~~wrong~~ **right** word")).toBe("<p>A <del>wrong</del> <strong>right</strong> word</p>");
  });

  it("gives an image its size and place from the {words} after it (Bootstrap's classes); unknown words and no words leave it as it was", () => {
    const context = { imageSrc: (i: string) => `/img/${i}`, pageOf: (k: string, i: string) => `/play/${k}/${i}`, thumbOf: (i: string) => `/t/${i}`, playLabel: "Play", packageLabel: "Open" };
    expect(renderMarkdown("![a](image:i1)", context)).toContain('class="img-fluid rounded my-2" src="/img/i1"');
    expect(renderMarkdown("![a](image:i1){small left}", context)).toContain('class="img-fluid rounded my-2 w-25 float-start me-3 mb-2"');
    expect(renderMarkdown("![a](image:i1){large right}", context)).toContain('class="img-fluid rounded my-2 w-75 float-end ms-3 mb-2"');
    expect(renderMarkdown("![a](image:i1){medium center}", context)).toContain('class="img-fluid rounded my-2 w-50 d-block mx-auto"');
    expect(renderMarkdown("![a](image:i1){huge sideways}", context)).toContain('class="img-fluid rounded my-2"');
    expect(renderMarkdown("![a](image:i1){small}", context)).not.toContain("{");
  });
});

describe("the card of a package with pictures of it", () => {
  const context = { imageSrc: (i: string) => `/img/${i}`, pageOf: (k: string, i: string) => `/play/${k}/${i}`, thumbOf: (i: string) => `/t/${i}`, playLabel: "Play", packageLabel: "Open it", coversOf: (id: string) => (id === "pk" ? ["a", "b", "c", "d"] : []) };

  it("shows three of them in the frame above its name, and the icon when there are none", () => {
    const html = renderMarkdown("[Summer](package:pk)", context);
    expect(html.match(/<img /g)).toHaveLength(3);
    expect(html).toContain('src="/t/a"');
    expect(html).not.toContain('src="/t/d"');
    expect(html.indexOf("<img")).toBeLessThan(html.indexOf("Summer"));
    expect(html).not.toContain("bi-box-seam");
    expect(renderMarkdown("[Other](package:none)", context)).toContain("bi-box-seam");
  });
});

describe("the width of a card", () => {
  const context = { imageSrc: (i: string) => `/img/${i}`, pageOf: (k: string, i: string) => `/play/${k}/${i}`, thumbOf: (i: string) => `/t/${i}`, playLabel: "Play", packageLabel: "Open it" };

  it("is a quarter, a half or three quarters of the text for small, medium and large; none is the full width; unknown words change nothing", () => {
    expect(renderMarkdown("::picture[p1]{small}", context)).toContain("text-decoration-none w-25");
    expect(renderMarkdown("[Our boat](picture:p1){medium}", context)).toContain("text-decoration-none w-50");
    expect(renderMarkdown("[Summer](package:k1){large}", context)).toContain("text-decoration-none w-75");
    expect(renderMarkdown("::picture[p1]", context)).not.toMatch(/ w-(25|50|75)/);
    expect(renderMarkdown("::picture[p1]{huge}", context)).not.toMatch(/ w-(25|50|75)/);
    expect(renderMarkdown("::picture[p1]{small}", context)).not.toContain("{small}");
  });

  it("has a place as an image has: left and right let the text run beside it, centre puts it in the middle", () => {
    expect(renderMarkdown("::picture[p1]{medium left}", context)).toContain("text-decoration-none w-50 float-start me-3");
    expect(renderMarkdown("[Summer](package:k1){small right}", context)).toContain("text-decoration-none w-25 float-end ms-3");
    expect(renderMarkdown("::picture[p1]{large center}", context)).toContain("text-decoration-none w-75 mx-auto");
  });

  it("is written by the editor after the card, and is not part of where the card leads or of the start shown on the tile", () => {
    expect(PostBodies.linkTo("picture", "p1", "x", true, "small")).toBe("::picture[p1]{small}");
    expect(PostBodies.linkTo("package", "k1", "Summer", true, "medium")).toBe("[Summer](package:k1){medium}");
    expect(PostBodies.linkTo("picture", "p1", "x", true, "huge")).toBe("::picture[p1]");
    expect(PostBodies.linkTo("picture", "p1", "x", true, "medium", "right")).toBe("::picture[p1]{medium right}");
    expect(PostBodies.linkTo("package", "k1", "Summer", true, "", "center")).toBe("[Summer](package:k1){center}");
    expect(PostBodies.linkTo("picture", "p1", "x", true, "small", "up")).toBe("::picture[p1]{small}");
    expect(PostBodies.linkTo("picture", "p1", "words", false, "small")).toBe("[words](picture:p1)");
    expect(PostBodies.references("::picture[p1]{small}\n\n[a](package:k1){large}")).toMatchObject({ pictures: ["p1"], packages: ["k1"] });
    expect(PostBodies.targets("::picture[p1]{small}")).toEqual(["::picture[p1]"]);
    expect(PostBodies.ingressOf("::picture[p1]{small}\n\nText [x](package:k1){medium} here", 50)).toBe("Text x here");
  });
});
