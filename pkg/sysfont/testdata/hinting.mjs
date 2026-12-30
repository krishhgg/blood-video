// Draws one page three times, with a font of the repository: as a web font, and installed with `hintnone` and with `hintslight` in
// the settings of fontconfig. Usage: node hinting.mjs OUT
//
// Expected, written before the recording on x86-64: installed with `hintnone` it has the same bytes as the web font, and with
// `hintslight` it has not. On Linux arm64 one line of another font was so. Both came true, on both machines (README.md).
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { environment, launch } from "../../../tools/reference/lib/browser.mjs";

const { PNG } = createRequire(new URL("../../../tools/reference/lib/browser.mjs", import.meta.url))("pngjs");
const out = process.argv[2];
const file = new URL("../../../fixtures/fonts/ptserif/PT_Serif-Web-Regular.ttf", import.meta.url);
mkdirSync(out, { recursive: true });
const LINES = [[13, 10.25], [20.3, 40.5], [33, 90], [56, 150.3]];
const pictures = {}, info = {};
for (const [name, style, family] of [["web", "hintslight", "Web"], ["none", "hintnone", "PT Serif"], ["slight", "hintslight", "PT Serif"]]) {
  const dir = mkdtempSync(`${tmpdir()}/hinting-`);
  mkdirSync(`${dir}/fonts`);
  copyFileSync(file, `${dir}/fonts/a.ttf`);
  const edits = ["pattern", "font"].map((target) => `<match target="${target}"><edit name="hinting" mode="assign"><bool>true</bool></edit><edit name="autohint" mode="assign"><bool>false</bool></edit><edit name="hintstyle" mode="assign"><const>${style}</const></edit></match>`);
  writeFileSync(`${dir}/fonts.conf`, `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${dir}/fonts</dir><cachedir>${dir}/cache</cachedir>${edits.join("")}</fontconfig>`);
  process.env.FONTCONFIG_FILE = `${dir}/fonts.conf`;
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 640, height: 260 }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><html lang="en"><style>@font-face{font-family:Web;src:url(data:font/ttf;base64,${readFileSync(file).toString("base64")})}body{margin:0;background:white}p{position:absolute;margin:0;left:12px;white-space:nowrap;font-family:'${family}'}</style>${LINES.map(([size, top]) => `<p style="font-size:${size}px;top:${top}px;line-height:${Math.ceil(size * 1.4)}px">Hamburg 0123 every word</p>`).join("")}`);
  await page.evaluate(async () => {
    await document.fonts.load("20px Web");
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
  });
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument");
  const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: "p" });
  const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
  const widths = await page.evaluate(() => [...document.querySelectorAll("p")].map((p) => p.getBoundingClientRect().width));
  info[name] = { fonts: fonts.map((f) => ({ name: f.postScriptName, project: f.isCustomFont })), widths };
  pictures[name] = await page.screenshot({ path: `${out}/hinting-${name}.png` });
  info.environment ??= await environment(browser);
  await browser.close();
}
const pixels = Object.fromEntries(Object.entries(pictures).map(([name, bytes]) => [name, PNG.sync.read(bytes).data]));
for (const name of ["none", "slight"]) {
  const off = [];
  for (let i = 0; i < pixels.web.length; i += 4) off.push(Math.max(...[0, 1, 2].map((c) => Math.abs(pixels.web[i + c] - pixels[name][i + c]))));
  info[name].sameBytes = pictures[name].equals(pictures.web);
  info[name].samePixels = off.every((v) => v === 0);
  info[name].above40 = off.filter((v) => v > 40).length;
  info[name].largest = off.reduce((a, b) => Math.max(a, b), 0);
}
writeFileSync(`${out}/hinting.json`, `${JSON.stringify(info, null, 1)}\n`);
console.log(JSON.stringify({ none: info.none, slight: info.slight }));
