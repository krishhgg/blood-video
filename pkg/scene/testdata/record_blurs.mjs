// Records the shadows of large-blurs.tsv in Chromium, each on a page of its own of 1920 by 1080 px.
//
//   node pkg/scene/testdata/record_blurs.mjs FOLDER
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes one PNG for each line, with the number
// of the line as its name. The columns are the kind of the corners (round is 16 px), width, height, x, y, blur, spread, scale,
// degrees, and the largest difference of a channel between pkg/draw and Chromium on Linux x86-64. That one is not measured
// here. In round and turned boxes the pixels next to the edge of the box do not count, because they differ also without a
// shadow.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const { chromium } = createRequire(resolve("tools/reference/package.json"))("playwright");
const folder = process.argv[2];
if (!folder) throw new Error("give a folder for the pictures");
mkdirSync(folder, { recursive: true });
const browser = await chromium.launch({ args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const left = [...readFileSync("pkg/scene/testdata/large-blurs.tsv", "utf8").trim().split("\n").entries()];
await Promise.all([1, 2, 3, 4].map(async () => {
  while (left.length > 0) {
    const [i, line] = left.shift();
    const [kind, w, h, x, y, blur, spread, scale, degrees] = line.split("\t");
    const [sin, cos] = [Math.sin, Math.cos].map((f) => +(f((degrees * Math.PI) / 180) * scale).toFixed(6));
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await page.setContent(`<style>body{margin:0;background:#fff;overflow:hidden}div{position:absolute;left:0;top:0}</style><div style="transform-origin:0 0;transform:matrix(${cos},${sin},${-sin},${cos},${x},${y})"><div style="width:${w}px;height:${h}px;border-radius:${kind === "round" ? 16 : 0}px;box-shadow:0 0 ${blur}px ${spread}px #000"></div></div>`);
    writeFileSync(join(folder, `${i + 1}.png`), await page.screenshot());
    await page.close();
  }
}));
await browser.close();
