// Reads the text of small pages in a real browser, as capture-project.mjs does, and looks whether any of it is missed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { launch } from "../lib/browser.mjs";
import { decode } from "../lib/compare.mjs";
import { judgeFrame } from "../lib/judge.mjs";
import { proveLines, textLines } from "../lib/text-lines.mjs";

const [width, height] = [200, 100];
const files = {
  "/text-lines.mjs": ["text/javascript", readFileSync(new URL("../lib/text-lines.mjs", import.meta.url))],
  "/poppins.ttf": ["font/ttf", readFileSync(new URL("../../../fixtures/fonts/poppins/Poppins-Regular.ttf", import.meta.url))],
};

async function read(browser, body) {
  const page = await browser.newPage({ viewport: { width, height } });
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
  const clear = decode(await page.screenshot());
  await page.close();
  const proof = proveLines(textLines(characters, width, height), picture, clear);
  return { ...proof, picture, missing: proof.characters - proof.lines.reduce((sum, l) => sum + l.characters, 0) };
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

  ["text that cannot be seen", `<div style="opacity: 0">Word</div><div style="display: none">Word</div><div style="visibility: hidden">Word</div><div style="font-size: 0">Word</div><div style="left: 300px">Word</div>`, "no text"],
];

test("no text of a page is missed", async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  for (const [name, body, expected] of pages) {
    await t.test(name, async () => {
      const { characters, ink, loose, missing } = await read(browser, body);
      const said = characters === 0 && ink === 0 ? "no text" : missing > 0 || loose > 0 ? "not compared" : ink > 0 ? "in boxes" : "not hidden";
      assert.equal(said, expected, JSON.stringify({ characters, ink, loose, missing }));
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
