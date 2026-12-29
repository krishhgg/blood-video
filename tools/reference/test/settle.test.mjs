import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import pngjs from "pngjs";
import { launch } from "../lib/browser.mjs";
import { settle } from "../lib/settle.mjs";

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
