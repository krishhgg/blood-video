// The alpha that Chromium uses for a colour that does not move, by the way it is written. It can be seen in a gradient: on
// white and on black the picture differs by 255 - 255 * alpha, in the mean of many pixels. One colour alone has a byte.
import { createRequire } from "node:module"; import { mkdirSync, writeFileSync } from "node:fs"; import path from "node:path";
const need = createRequire(path.resolve("tools/reference/package.json")), { chromium } = need("playwright"), { PNG } = need("pngjs"); mkdirSync("out", { recursive: true });
const browser = await chromium.launch({ args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb"] }), page = await browser.newPage({ viewport: { width: 256, height: 128 }, deviceScaleFactor: 1 });
await page.setContent(`<body style="margin:0;background:#fff"><div style="position:absolute;left:128px;width:128px;height:128px;background:#000"></div><div id=a style="position:absolute;width:128px;height:128px"></div><div id=b style="position:absolute;left:128px;width:128px;height:128px"></div>`);
const alphas = ["0.5", "0.4", "0.15", "0.05", "0.02", "0.1", "0.3", "0.7", "0.9", "0.35", "0.01", "0.03", "0.07", "0.12", "0.25", "0.33", "0.45", "0.55", "0.62", "0.66", "0.75", "0.85", "0.95", "35%", "1.5%"];
const forms = [(a) => `rgba(0, 102, 102, ${a})`, (a) => `rgb(0, 102, 102, ${a})`, (a) => `rgba(0%, 40%, 40%, ${a})`, (a) => `rgb(0 102 102 / ${a})`, (a) => `rgba(0 102 102 / ${a})`, (a) => `hsla(180, 100%, 20%, ${a})`, (a) => `hsl(180 100% 20% / ${a})`];
const shot = async (image) => { await page.evaluate((image) => { a.style.background = b.style.background = image; }, image); return PNG.sync.read(await page.screenshot()).data; };
const mean = (data, from) => { let sum = 0; for (let y = 0; y < 128; y++) for (let x = from; x < from + 128; x++) for (let c = 0; c < 3; c++) sum += data[(y * 256 + x) * 4 + c]; return sum / (128 * 128 * 3); };
const rows = [`# ${browser.version()} ${process.arch}`, "color\t255 alpha in a gradient\tbytes of one colour that are not those of the first form"];
for (const alpha of alphas) {
  const first = await shot(forms[0](alpha));
  for (const form of forms) {
    const color = form(alpha), one = await shot(color), moving = await shot(`linear-gradient(90deg, ${color}, ${color.replace("180", "0").replace(/0(,? )102(,? )102/, "102$10$20").replace("0%, 40%, 40%", "40%, 0%, 0%")})`);
    let other = 0; for (let i = 0; i < one.length; i++) if (one[i] !== first[i]) other++;
    rows.push([color, (255 - mean(moving, 0) + mean(moving, 128)).toFixed(3), other].join("\t"));
  }
}
writeFileSync("out/still-alphas.tsv", rows.join("\n") + "\n"); await browser.close();
