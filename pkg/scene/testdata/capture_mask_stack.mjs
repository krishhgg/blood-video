// Records eight elements over each other, each with a blurred backdrop and a mask of its own, as sites fade a list into a blur.
//   OUT=folder node pkg/scene/testdata/capture_mask_stack.mjs
// For each page NAME it writes mask-stack-NAME-before.png without the eight elements, and mask-stack-NAME.png with them. Those of two pages are stored,
// from Linux x86-64.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const { chromium } = createRequire(resolve("tools/reference/package.json"))("playwright");
const OUT = process.env.OUT ?? "pkg/scene/testdata";
const rows = (look) => Array.from({ length: 5 }, (_, i) => `<div style="left:57px;top:${176 + i * 88}px;width:1166px;height:80px;border-radius:14px;box-sizing:border-box;${look(i)}"></div><div style="left:${630 + i * 3}px;top:${206 + i * 88}px;width:20px;height:20px;background:#111;border-radius:${i * 2}px"></div>`).join("");
const pages = {
  "rows": rows(() => "border:1px solid #e5e5e5;background:#fff"),
  "colours": rows((i) => `background:${["#e11d48", "#2563eb", "#facc15", "#16a34a", "#7c3aed"][i]}`),
  "gradient": `<div style="left:0;top:0;width:1280px;height:720px;background:linear-gradient(115deg,#0b1f24,#f97316 30%,#22d3ee 60%,#fef08a)"></div>${rows((i) => `background:rgba(255,255,255,0.${i + 2})`)}`,
};
const STACK = [0.5, 1, 2, 4, 8, 16, 32, 64].map((level, i) => { const s = i * 12.5;
  const mask = i === 7 ? "rgba(0,0,0,0) 87.5%,rgba(0,0,0,1) 100%" : `rgba(0,0,0,0) ${s}%,rgba(0,0,0,1) ${s + 12.5}%,rgba(0,0,0,1) ${s + 25}%,rgba(0,0,0,0) ${s + 37.5}%`;
  return `<div class="blur" style="left:0;top:240px;width:1198px;height:160px;z-index:${i + 1};backdrop-filter:blur(${level}px);mask-image:linear-gradient(to bottom,${mask})"></div>`; }).join("");
const browser = await chromium.launch({ headless: true, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
mkdirSync(OUT, { recursive: true });
for (const [name, body] of Object.entries(pages)) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.setContent(`<style>body{margin:0;background:#fff}div{position:absolute}</style><div style="left:41px;top:160px;width:1198px;height:400px;overflow:hidden"><div style="left:-41px;top:-160px;width:1280px;height:720px">${body}</div>${STACK}</div>`);
  writeFileSync(`${OUT}/mask-stack-${name}.png`, await page.screenshot());
  await page.addStyleTag({ content: ".blur{display:none}" });
  writeFileSync(`${OUT}/mask-stack-${name}-before.png`, await page.screenshot());
  await page.close();
}
await browser.close();
