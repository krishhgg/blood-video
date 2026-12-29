import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const dir = join(import.meta.dirname, "../layout");
const pages = readdirSync(dir).filter((f) => f.endsWith(".html"));

test("layout pages use inline styles, our two families, and no PT Serif ligatures", () => {
  assert.ok(pages.length >= 30, `${pages.length} pages`);
  for (const page of pages) {
    const html = readFileSync(join(dir, page), "utf8");
    const body = html.slice(html.indexOf("<body>"));
    assert.doesNotMatch(body, /<style|<script|class=/, page);
    assert.match(body, /<div id="root" style="position: relative; width: \d+px; height: \d+px;/, page);
    for (const [, family] of body.matchAll(/font-family: ([^;"]*)/g)) assert.match(family, /^'(Poppins|PT Serif)'$/, page);
    const text = body.replace(/<[^>]*>/g, "\n");
    assert.doesNotMatch(text, /f[il]/, page);
  }
});

const reference = (name) => JSON.parse(readFileSync(join(dir, "reference/linux-x64", `${name}.json`), "utf8"));
const linesOf = ({ elements }) => elements.flatMap((el) => (el.text ?? []).flatMap((run) => run.lines));

test("every page has a reference, and there are no others", () => {
  const names = (extension) => readdirSync(join(dir, "reference/linux-x64")).filter((f) => f.endsWith(extension) && f !== "environment.json");
  for (const extension of [".json", ".png"]) {
    assert.deepEqual(names(extension).sort(), pages.map((page) => page.replace(".html", extension)).sort());
  }
});

test("no text runs past the edge of a page, apart from the page about clipping", () => {
  for (const name of pages.map((page) => page.replace(".html", "")).filter((page) => page !== "rounded-clip")) {
    const page = reference(name);
    // y and height cover the font's ascent and descent. With a tight line height that reaches past the
    // letters, so this looks at the baseline.
    for (const { x, width, baseline, text } of linesOf(page)) {
      assert.ok(x >= 0 && x + width <= page.width && baseline > 0 && baseline < page.height, `${name}: "${text}"`);
    }
  }
});

test("text-breaks breaks at hyphens, and its long word meets no other box", () => {
  const page = reference("text-breaks");
  const lines = linesOf(page);
  assert.deepEqual(lines.map((line) => line.text), [
    "A long-", "awaited,", "well-", "known", "unbreakablelongwordhere", "ends.",
    "Two spaces\nand", "a source line", "then a break", "No wrapping here",
  ]);
  const word = lines[4];
  const [first, second, third] = page.elements.slice(1).map((el) => el.box);
  assert.ok(word.width > first.width, "the long word does not overflow");
  for (const box of [second, third]) assert.ok(word.x + word.width < box.x);
});
