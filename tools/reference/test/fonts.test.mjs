// Starts Chrome.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { launch } from "../lib/browser.mjs";
import { checkFonts, fontProblem } from "../lib/fonts.mjs";

const files = {
  "Poppins 400": "poppins/Poppins-Regular.ttf",
  "Poppins 700": "poppins/Poppins-Bold.ttf",
  "PT Serif 400": "ptserif/PT_Serif-Web-Regular.ttf",
  "PT Serif 700": "ptserif/PT_Serif-Web-Bold.ttf",
};
const rule = (name, file = files[name]) => {
  const [, family, weight] = name.match(/^(.*) (\d+)$/);
  const data = readFileSync(new URL(`../../../fixtures/fonts/${file}`, import.meta.url)).toString("base64");
  return `@font-face { font-family: "${family}"; font-weight: ${weight}; src: url(data:font/ttf;base64,${data}); }`;
};
const all = Object.keys(files);

test("fontProblem refuses an installed font with the right name", () => {
  const problem = (isCustomFont) => fontProblem({ family: "Poppins", weight: "400", fonts: [{ isCustomFont, familyName: "Poppins", postScriptName: "Poppins-Regular" }] });
  assert.equal(problem(true), null);
  assert.match(problem(false), /but was drawn with Poppins-Regular/);
});

test("checkFonts, in the real browser", async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const check = async (rules, body) => {
    const page = await browser.newPage();
    await page.setContent(`<style>${rules.join("\n")}</style><div id="root">${body}</div>`);
    await page.evaluate(() => Promise.all([...document.fonts].map((face) => face.load())));
    return checkFonts(page, "page").finally(() => page.close());
  };
  const bold = (family) => `<div style="font-family: '${family}'; font-weight: 700">Bold <span style="font-weight: 400">and not</span></div>`;

  await t.test("accepts both families in both weights", async () =>
    assert.equal(await check(all.map((n) => rule(n)), bold("Poppins") + bold("PT Serif")), 4));
  for (const family of ["Poppins", "PT Serif"]) {
    await t.test(`refuses ${family} Bold faked from Regular`, () =>
      assert.rejects(check(all.filter((n) => n !== `${family} 700`).map((n) => rule(n)), bold(family)), /asks for .* 700 but was drawn with .*-Regular/));
  }
  await t.test("refuses a rule that points at the wrong file", () =>
    assert.rejects(check([rule("Poppins 700", files["Poppins 400"]), rule("Poppins 400")], bold("Poppins")), /drawn with Poppins-Regular/));
  await t.test("refuses a system font", () => assert.rejects(check([], bold("Poppins")), /but was drawn with/));
  await t.test("refuses a weight that we have no file for", () =>
    assert.rejects(check(all.map((n) => rule(n)), '<div style="font-family: Poppins; font-weight: 500">Medium</div>'), /Poppins 500, which is not one/));
});
