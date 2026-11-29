import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// **ASK THE USER before changing what this test guards, or the test itself** (the drag is as they want it).
// **While a piece is carried only what is carried is drawn again** (rule 16 of CLAUDE.md). It was built once and then lost under later changes, and the frontend has no tests of its own, so what it
// takes is looked for here, in the source of the board.
const read = (file: string) => readFileSync(path.resolve(__dirname, "../../frontend/src", file), "utf8").replace(/\r\n/g, "\n");
const board = read("app/board/jigsaw-board/jigsaw-board.ts");
const template = read("app/board/jigsaw-board/jigsaw-board.html");
const styles = read("styles.scss");

/** the source from where `from` is found to where `to` is next found */
const part = (source: string, from: string, to: string) => {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start + from.length);
  expect(start, from).toBeGreaterThanOrEqual(0);
  expect(end, to).toBeGreaterThan(start);
  return source.slice(start, end);
};

/** the declarations of a stylesheet, each with the selectors it is inside (the outermost first); comments are left out, and quoted text and `#{...}` are not taken for braces */
const declarations = (source: string) => {
  const found: { inside: string[]; text: string }[] = [];
  const inside: string[] = [];
  let text = "";
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    const two = source.slice(i, i + 2);
    const upTo = (end: string) => {
      const at = source.indexOf(end, i + end.length);
      return at < 0 ? source.length : at;
    };
    if (two === "//") i = upTo("\n");
    else if (two === "/*") i = upTo("*/") + 1;
    else if (c === '"' || c === "'" || two === "#{") {
      const end = upTo(two === "#{" ? "}" : c);
      text += source.slice(i, end + 1);
      i = end;
    } else if (c === "{") {
      inside.push(text.trim());
      text = "";
    } else if (c === ";" || c === "}") {
      if (text.trim()) found.push({ inside: [...inside], text: text.trim() });
      if (c === "}") inside.pop();
      text = "";
    } else text += c;
  }
  return found;
};

describe("while a piece is carried only what is carried is drawn again", () => {
  it("the board listens to the moves of the pointer outside Angular, never in its template (that checks every piece at every move)", () => {
    expect(part(template, "<div #root", '<div class="scale-sizer"')).not.toContain("(pointermove)=");
    expect(board).toMatch(/runOutsideAngular\(\(\) => board\.addEventListener\('pointermove'/);
  });

  it("a move of a carried piece writes on its elements only: no signal and no model is set", () => {
    const moving = part(board, "if (free && screen) {", "return;") + part(board, "private carried(", "private movedTo(");
    expect(moving).toContain("element.style.transform");
    expect(moving).not.toMatch(/\.set\(|\.update\(|this\.apply\(/);
  });

  it("the carried pieces have graphics layers of their own, so what is under them is left as it is", () => {
    expect(styles).toMatch(/\.board-root\.is-layered \.placed-object\.is-held \{\s*will-change: transform;/);
    expect(template).toContain('[class.is-layered]="layered()"');
    expect(Number(/const OWN_LAYER_MAX = (\d+);/.exec(board)?.[1])).toBeGreaterThan(0); // switched off on purpose: change this too
  });

  it("no filter on a piece, carried or not: Safari on a phone cut off its tabs, which reach out of its square (the shadow is drawn)", () => {
    const all = declarations(styles);
    const ofPieces = all.filter((d) => d.inside.some((s) => /\.is-held|app-puzzle-piece/.test(s)));
    expect(ofPieces.map((d) => d.text)).toContain("will-change: transform"); // the rules of a piece are really read
    expect(ofPieces.filter((d) => /^filter\s*:/.test(d.text))).toEqual([]);
  });
});
