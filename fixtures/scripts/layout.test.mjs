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
