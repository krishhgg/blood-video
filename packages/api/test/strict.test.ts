// White space and numbers in CSS are read as strictly as a browser reads them, or the text is refused. The questions and what Chrome answers
// are in fixtures/strict/cases.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFont } from "../src/canvas-font.ts";
import { elementOfNode } from "../src/element.ts";
import { FontFace } from "../src/environment.ts";
import { facesFor } from "../src/font-match.ts";
import { readQuery } from "../src/media.ts";
import { search } from "../src/search.ts";
import { append, HostElement } from "../src/tree.ts";
import { BEFORE, CASES, OTHERS, SEARCHED } from "./fixtures/strict/cases.mjs";

const REFUSED = "refused";
interface Style { cssText: string; setProperty(name: string, value: string): void; getPropertyValue(name: string): string }
const newStyle = () => (elementOfNode(new HostElement("div", {})) as { style: Style }).style;
const orRefused = (ask: () => unknown): unknown => {
  try {
    return ask();
  } catch (error) {
    assert.match((error as Error).message, /not supported|cannot|not known|only/i);
    return REFUSED;
  }
};

const [tag, attributes, [innerTag, innerAttributes]] = SEARCHED;
const around = new HostElement("section", {});
const outer = new HostElement(tag, { ...attributes });
append(outer, new HostElement(innerTag, innerAttributes));
append(around, outer);

const KINDS: Record<string, (text: string) => unknown> = {
  text(text) {
    const style = newStyle();
    style.cssText = `color: blue;${text}`;
    return style.getPropertyValue("width");
  },
  font(text) {
    const font = readFont(text);
    return font === null ? REFUSED : `${font.size}px`;
  },
  media: (text) => readQuery(text)?.matches(() => ({ width: 800, height: 600 }) as never) ?? REFUSED,
  search: (text) => search(text, around, () => { throw new Error("not supported"); }).length,
  face: (text) => new FontFace("a", text) !== null,
  weight(weight) {
    const found = facesFor([new FontFace("a", "url(x.woff)", { weight })], "400 12px a", "x");
    return typeof found === "string" ? REFUSED : "400";
  },
};
const answerTo = (kind: string, text: string) =>
  orRefused(() => {
    if (!kind.startsWith("style ")) return KINDS[kind]!(text);
    const name = kind.slice(6);
    const style = newStyle();
    if (BEFORE[name] !== undefined) style.setProperty(name, BEFORE[name]);
    style.setProperty(name, text);
    return style.getPropertyValue(name);
  });

test("each text gives what Chrome gives, or is refused", () => {
  for (const [kind, text, wanted] of CASES) {
    const own = answerTo(kind, text);
    // What a browser cannot read is refused. Of the rest, only a margin with two lengths is, because it is not read back here.
    if (own === REFUSED) assert.ok(kind === "style margin" || OTHERS.some((sign) => text.includes(sign)) || /\d\.(?!\d)/.test(text), `${kind} ${JSON.stringify(text)} is refused`);
    else assert.equal(own, wanted, `${kind} ${JSON.stringify(text)}`);
  }
});
