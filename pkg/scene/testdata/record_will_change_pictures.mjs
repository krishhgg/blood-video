// Records how far the pictures of a box with `will-change` are from those of the same box without it. Nothing reads the
// numbers. docs/css.md names them where it says when there is a warning.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_will_change_pictures.mjs > pkg/scene/testdata/will-change-pictures.tsv
//
// Per line 10 boxes with a fixed seed: how many pictures are the same, the largest step of 255 between the others, and
// how many pixels are more than 2 and more than 16 steps apart, in the worst of them.
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";
let state = 9; const next = () => { state = (state + 0x6d2b79f5) >>> 0; let t = Math.imul(state ^ (state >>> 15), state | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (l) => l[Math.floor(next() * l.length)];
const whole = (n) => String(Math.floor(next() * n)), part = (n) => (next() * n).toFixed(2);
const browser = await launch(); const page = await browser.newPage({ viewport: { width: 240, height: 160 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(`${REPO}/fixtures/layout/block-flow.html`).href); await page.evaluate(() => document.fonts.ready);
const inner = { box: (v) => `<div style="background: #06c; width: ${v(90)}px; height: ${v(50)}px"></div>`, round: (v) => `<div style="background: #06c; width: ${v(90)}px; height: ${v(50)}px; border-radius: 9px"></div>`, shadow: (v) => `<div style="background: #06c; width: ${v(90)}px; height: ${v(50)}px; box-shadow: 0 2px 6px #000"></div>`, text: () => "The river keeps", "half clear": (v) => `<div style="background: rgba(170, 51, 0, 0.5); width: ${v(90)}px; height: ${v(50)}px"></div>`, "opacity 0.5": (v) => `<div style="opacity: 0.5; background: #a30; width: ${v(90)}px; height: ${v(50)}px"></div>` };
const moves = { "no own transform": () => "", "own translate, whole": () => `transform: translateX(${whole(60)}px)`, "own translate, parts": () => `transform: translateX(${part(60)}px)`, "own scale": () => `transform: scale(${(0.5 + next()).toFixed(2)})`, "own rotate": () => `transform: rotate(${part(40)}deg)` };
const rgba = (s) => page.evaluate(async (b) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${b}`)).blob()); const c = new OffscreenCanvas(i.width, i.height).getContext("2d"); c.drawImage(i, 0, 0); return Array.from(c.getImageData(0, 0, i.width, i.height).data); }, s);
console.log(["move", "place", "content", "will-change", "same of 10", "largest step", "most pixels over 2 steps", "most pixels over 16 steps"].join("\t"));
for (const [move, own] of Object.entries(moves)) for (const [place, v] of [["whole", whole], ["parts", part]]) for (const [name, make] of Object.entries(inner)) {
  const sum = { "transform": [0, 0, 0, 0], "opacity": [0, 0, 0, 0] };
  for (let n = 0; n < 10; n++) {
    const x = v(60), y = v(60), o = own(), size = pick(["16px", "21px", "13.3px"]), html = make(v), shots = [];
    for (const w of ["auto", "transform", "opacity"]) {
      await page.evaluate(([x, y, own, html, size]) => { document.body.innerHTML = `<div style="margin-left: ${x}px; padding-top: ${y}px"><div style="width: 120px; ${own}; font: ${size}/1.3 'PT Serif'; color: #000">${html}</div></div>`; }, [x, y, `${o}; will-change: ${w}`, html, size]);
      shots.push((await page.screenshot()).toString("base64"));
    }
    const base = await rgba(shots[0]);
    for (const [k, i] of [["transform", 1], ["opacity", 2]]) {
      if (shots[i] === shots[0]) { sum[k][0]++; continue; }
      const got = await rgba(shots[i]); let most = 0, two = 0, many = 0;
      for (let p = 0; p < got.length; p += 4) { const d = Math.max(...[0, 1, 2].map((c) => Math.abs(got[p + c] - base[p + c]))); most = Math.max(most, d); if (d > 2) two++; if (d > 16) many++; }
      sum[k][1] = Math.max(sum[k][1], most); sum[k][2] = Math.max(sum[k][2], two); sum[k][3] = Math.max(sum[k][3], many);
    }
  }
  for (const [k, r] of Object.entries(sum)) console.log([move, place, name, k, ...r].join("\t"));
}
await browser.close();
