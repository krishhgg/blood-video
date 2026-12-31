// Starts Chrome.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import pngjs from "pngjs";
import { launch } from "../lib/browser.mjs";
import { hideUntilSettled, settle } from "../lib/settle.mjs";

const { PNG } = pngjs;
const white = PNG.sync.write(Object.assign(new PNG({ width: 80, height: 80, colorType: 2 }), { data: Buffer.alloc(80 * 80 * 4, 255) }), { colorType: 2 });
const body = `<body style="margin: 0; background: white"><div id="root" style="width: 100px; height: 100px">
  <div style="width: 80px; height: 80px; border-radius: 30px; overflow: hidden; background-color: black">
    <img src="http://picture.test/white.png" style="display: block; width: 80px; height: 80px"></div></div>`;

test("settle gives one picture, however late an image arrives", async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  for (const delay of [0, 300]) {
    const page = await browser.newPage({ viewport: { width: 100, height: 100 } });
    await page.route("**/white.png", async (route) => {
      await wait(delay);
      await route.fulfill({ body: white, contentType: "image/png" });
    });
    await page.setContent(body, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.deepEqual(await settle(page), { width: 100, height: 100 });
    // White on white: any other colour is the black background, left over from a paint before the image.
    const { data } = PNG.sync.read(await page.screenshot());
    assert.ok(data.every((value) => value === 255), `the background shows after ${delay} ms`);
    await page.close();
  }
});

test("settle gives one picture, whichever size of an image a page shows first", async (t) => {
  const river = readFileSync(new URL("../../../fixtures/title-card/public/river.png", import.meta.url));
  const browser = await launch();
  t.after(() => browser.close());
  const draw = async (first, prepare) => {
    const page = await browser.newPage({ viewport: { width: 80, height: 50 } });
    await page.route("**/river.png", (route) => route.fulfill({ body: river, contentType: "image/png" }));
    await page.route("**/page.html", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><style>.later { display: none }</style><body style="margin: 0"><div id="root" style="width: 80px; height: 50px">
      ${[24, 11].map((width) => `<img src="river.png" class="${width === first ? "" : "later"}" style="width: ${width}px; height: ${width === 24 ? 16 : 9}px">`).join("")}</div>` }));
    await prepare(page);
    await page.goto("http://picture.test/page.html");
    await page.screenshot();
    await page.evaluate(() => document.querySelector(".later").classList.remove("later"));
    await settle(page);
    const { data } = PNG.sync.read(await page.screenshot());
    await page.close();
    return data;
  };
  assert.deepEqual(await draw(11, hideUntilSettled), await draw(24, hideUntilSettled));
  // Without hiding, the order shows. If this fails, the browser no longer needs the step.
  assert.notDeepEqual(await draw(11, () => {}), await draw(24, () => {}));
});

test("settle leaves no trace of the hiding", async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const src = `data:image/png;base64,${white.toString("base64")}`;
  await hideUntilSettled(page);
  for (const style of ["visibility: hidden;", "visibility: visible !important;", ""]) {
    await page.route("**/page.html", (route) => route.fulfill({ contentType: "text/html", body: `<div id="root"><img src="${src}" style="${style}"><b>text</b></div>` }));
    await page.goto("http://picture.test/page.html");
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("b")).visibility), "hidden");
    await settle(page);
    assert.deepEqual(await page.evaluate(() => [document.images[0].style.cssText, getComputedStyle(document.querySelector("b")).visibility, document.adoptedStyleSheets.length, "settling" in window]), [style, "visible", 0, false]);
    await page.unroute("**/page.html");
  }
});

test("settle refuses a broken image", async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent('<div id="root"><img src="data:image/png;base64,AAAA"></div>');
  await assert.rejects(settle(page), /decode|EncodingError/i);
});

test("settle keeps the display value that a page gives #root", async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  for (const style of ["display: flex;", "display: grid !important;", ""]) {
    await page.setContent(`<div id="root" style="${style}">text</div>`);
    await settle(page);
    assert.equal(await page.evaluate(() => document.getElementById("root").style.cssText), style);
  }
});
