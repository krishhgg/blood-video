// Starts Chrome. Reads the text of small pages in a real browser, as capture-project.mjs does, and looks whether any of it is missed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { launch } from "../lib/browser.mjs";
import { decode } from "../lib/compare.mjs";
import { judgeFrame } from "../lib/judge.mjs";
import { noteShadowRoots, proveLines, textLines } from "../lib/text-lines.mjs";

const [width, height] = [200, 100];
const files = {
  "/text-lines.mjs": ["text/javascript", readFileSync(new URL("../lib/text-lines.mjs", import.meta.url))],
  "/poppins.ttf": ["font/ttf", readFileSync(new URL("../../../fixtures/fonts/poppins/Poppins-Regular.ttf", import.meta.url))],
};

async function read(browser, body) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.addInitScript(`(${noteShadowRoots})(window)`);
  await page.route("**/*", (route) => {
    const { pathname } = new URL(route.request().url());
    const [contentType, content] = files[pathname] ?? ["text/html", `<!doctype html><meta charset="utf-8"><style>
      @font-face { font-family: Poppins; src: url(/poppins.ttf) } body { margin: 0; background: white; font: 32px/40px Poppins } div { position: absolute }</style><body>${body}</body>`];
    return route.fulfill({ contentType, body: content });
  });
  await page.goto("http://text.test/");
  await page.evaluate(() => document.fonts.load("32px Poppins").then(() => document.fonts.ready));
  const characters = await page.evaluate(async () => (await import("/text-lines.mjs")).readCharacters(document));
  const picture = decode(await page.screenshot());
  await page.evaluate(async () => {
    const style = document.createElement("style");
    style.textContent = (await import("/text-lines.mjs")).CLEAR_TEXT;
    document.head.append(style);
  });
  const uncleared = await page.evaluate(async () => (await import("/text-lines.mjs")).uncleared(document));
  const clear = decode(await page.screenshot());
  await page.close();
  const proof = proveLines(textLines(characters, width, height), picture, clear);
  return { ...proof, uncleared, picture, missing: proof.characters - proof.lines.reduce((sum, l) => sum + l.characters, 0) };
}

const W = (left) => `<div style="left: ${left}px; top: 20px">W</div>`;
// For each page what the capture has to say: "in boxes", "not compared" or "no text".
const pages = [
  ["words", `<div style="left: 10px; top: 20px">AVAVA To</div>`, "in boxes"],
  ["a turned word", `<div style="left: 40px; top: 20px; transform: rotate(3deg) scale(1.2)">Word</div>`, "in boxes"],
  ["a letter that the edge cuts", W(-25), "in boxes"],
  ["text in a drawing", `<svg width="200" height="100"><text x="10" y="50" fill="navy">Word</text></svg>`, "in boxes"],
  ["opacity on an element without a box", `<div style="left: 10px; top: 20px"><span style="display: contents; opacity: 0">Word</span></div>`, "in boxes"],

  ["generated text of an element without a size", `<style>#a::before { content: "Hi"; position: absolute }</style><div id="a" style="left: 20px; top: 20px; width: 0; height: 0"></div>`, "not compared"],
  ["generated text after the body", `<style>body::after { content: "Hi" }</style>`, "not compared"],
  ["an accent without a letter", `<div style="left: 60px; top: 20px">\u0301</div>`, "not compared"],
  // The browser draws the dot like text, and says to no script where it is.
  ["a list with dots", `<div style="left: 10px; top: 20px"><ul style="margin: 0"><li>One</li></ul></div>`, "not compared"],
  ["a numbered list", `<div style="left: 10px; top: 20px"><ol style="margin: 0"><li>One</li></ol></div>`, "not compared"],
  ["an open shadow root", `<div id="a"></div><script>a.attachShadow({ mode: "open" }).innerHTML = "Word"</script>`, "not compared"],
  ["a closed shadow root", `<div id="a"></div><script>a.attachShadow({ mode: "closed" }).innerHTML = "Word"</script>`, "not compared"],
  ["a shadow far from its text", `<div style="left: 10px; top: 0; text-shadow: 60px 50px red">Hi</div>`, "not compared"],

  // All of this text stands outside of the picture, and only what it throws into it can be seen.
  ["a black shadow that no other rule beats", `<style>#a { left: -60px; top: 30px; color: transparent; text-shadow: 90px 0 black !important }</style><div id="a">Hi</div>`, "not compared"],
  ["the shadow of a first letter", `<style>#a { left: -60px; top: 30px } #a::first-letter { text-shadow: 90px 0 black }</style><div id="a">Hi</div>`, "not compared"],
  ["the shadow of generated text", `<style>#a { left: -60px; top: 30px } #a::after { content: "Hi"; text-shadow: 90px 0 black !important }</style><div id="a"></div>`, "not compared"],
  ["a line far under its text", `<div style="left: 20px; top: -60px; text-decoration: underline red; text-underline-offset: 50px">Word</div>`, "not compared"],
  ["the shadow of a gradient in the shape of text", `<div style="left: -60px; top: 30px; background: linear-gradient(red, red); -webkit-background-clip: text; color: transparent; filter: drop-shadow(90px 0 black)">Hi</div>`, "not compared"],
  ["a shadow in a closed shadow root", `<div id="a"></div><script>a.attachShadow({ mode: "closed" }).innerHTML = '<div style="position: absolute; left: -60px; text-shadow: 90px 0 black !important">Hi</div>'</script>`, "not compared"],
  ["a drawing in the shape of text", `<svg width="200" height="100"><clipPath id="c"><text x="10" y="50">Word</text></clipPath><rect width="200" height="100" clip-path="url(#c)"/></svg>`, "not compared"],
  ["black text that no other rule beats", `<div style="left: 10px; top: 20px; -webkit-text-fill-color: black !important">Word</div>`, "not compared"],
  ["a drawing with text that no other rule beats", `<svg width="200" height="100"><text x="10" y="50" style="fill: black !important">Word</text></svg>`, "not compared"],
  // The gradient does not go away with the text, but the characters have their box.
  ["a gradient in the shape of text", `<div style="left: 10px; top: 20px; background: linear-gradient(red, blue); -webkit-background-clip: text; color: transparent">Word</div>`, "in boxes, always visible"],

  ["text that cannot be seen", `<div style="opacity: 0">Word</div><div style="display: none">Word</div><div style="visibility: hidden">Word</div><div style="font-size: 0">Word</div><div style="left: 300px">Word</div>`, "no text"],
];

test("no text of a page is missed", async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  for (const [name, body, expected] of pages) {
    await t.test(name, async () => {
      const { characters, ink, loose, missing, uncleared } = await read(browser, body);
      const said = characters === 0 && ink === 0 && uncleared === 0 ? "no text" : missing > 0 || loose > 0 || uncleared > 0 ? "not compared" : ink > 0 ? "in boxes" : "in boxes, always visible";
      assert.equal(said, expected, JSON.stringify({ characters, ink, loose, missing, uncleared }));
    });
  }
});

test("a cut letter that is moved by one pixel fails", async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const { picture, lines } = await read(browser, W(-25));
  const moved = await read(browser, W(-24));
  const boxes = lines.map((l) => l.box);
  assert.deepEqual(judgeFrame(picture, picture, boxes).failures, []);
  assert.match(judgeFrame(picture, moved.picture, boxes).failures.join(), /text 1 .*SSIM/);
});

test("no letter comes in at an edge without being noticed", async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const at = (side, inside) => `<div style="left: 120px; top: 40px">A</div><div style="${side}: ${side === "left" || side === "right" ? "top" : "left"}: 30px"><span id="w" style="display: block; line-height: normal">W</span></div>`
    .replace(`${side}: `, `${{ left: "right", right: "left", top: "bottom", bottom: "top" }[side]}: calc(100% - ${inside}px); `);
  let onlyAtTheEdge = 0;
  const missed = [];
  for (const side of ["left", "right", "top", "bottom"]) {
    const pages = [];
    for (const inside of [-2, -1, 0, 1, 2, 3, 4]) pages.push(await read(browser, at(side, inside)));
    for (const [i, reference] of pages.entries()) {
      const boxes = reference.lines.map((l) => l.box);
      assert.deepEqual(judgeFrame(reference.picture, reference.picture, boxes, reference.plain).failures, []);
      for (const candidate of pages.slice(i + 1)) {
        const { failures, maxDifference, flat } = judgeFrame(reference.picture, candidate.picture, boxes, reference.plain);
        if (maxDifference <= 2) continue;
        if (failures.length === 0) missed.push(`${side} ${i}: a difference of ${maxDifference} passes`);
        if (flat.largest <= 2) onlyAtTheEdge++;
      }
    }
  }
  assert.deepEqual(missed, []);
  assert.ok(onlyAtTheEdge > 0, "no case that the check of flat areas misses");
});

test("a letter that comes in beside something else at the edge fails", async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  // A grey stripe stands still at the place where the letter comes in.
  const page = (inside) => `<div style="left: 120px; top: 40px">A</div><div style="left: 0; top: 30px; width: 5px; height: 1px; background: #ddd"></div><div style="right: calc(100% - ${inside}px); top: 30px">W</div>`;
  const reference = await read(browser, page(-1));
  const boxes = reference.lines.map((l) => l.box);
  assert.ok(reference.plain.length > 0);
  assert.deepEqual(judgeFrame(reference.picture, reference.picture, boxes, reference.plain).failures, []);
  for (const inside of [2, 3]) assert.match(judgeFrame(reference.picture, (await read(browser, page(inside))).picture, boxes, reference.plain).failures.join(), /plain place at 0,/);
});
