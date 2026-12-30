// Records how Chromium draws text shadows.
//
//   node pkg/draw/testdata/capture_text_shadows.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes text-shadows.png with one case in each cell of
// 240 by 120 px, and text-shadows.tsv with a line for each: the name, the ground, the transform as `scale x y`, the text as
// `font size x baseline spacing color word`, and its shadows as `x y blur color`, separated by `;`, the first one on top. The last
// 60 are titles with random numbers. OUT is another folder to write to. The stored files are from Linux x86-64.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const OUT = process.env.OUT ?? "pkg/draw/testdata";
const [WIDE, HIGH, COLUMNS] = [240, 120, 6];
const FONTS = { poppins: "poppins/Poppins-Regular", bold: "poppins/Poppins-Bold", serif: "ptserif/PT_Serif-Web-Regular", serifbold: "ptserif/PT_Serif-Web-Bold" };

const cases = [];
const add = (name, shadows, { ground = "255,255,255", scale = "1 0 0", text = "poppins 32 30 70 0 0,0,0,0 Hamburg" } = {}) => cases.push([name, ground, scale, text, [shadows].flat().join(";")]);
// The shadow alone, because the text is clear.
for (const blur of [0, 0.4, 0.6, 0.7, 1, 1.5, 2, 3, 3.9, 4, 6, 8, 12, 20, 40]) add(`blur ${blur}`, `4 6 ${blur} 0,0,0,1`);
for (const [font, size] of [["bold", 12], ["bold", 48], ["serif", 14], ["serif", 60], ["serifbold", 24], ["poppins", 90], ["bold", 160]]) for (const blur of [0, 2, 10]) add(`${font} ${size}, blur ${blur}`, `2 3 ${blur} 20,40,90,1`, { text: `${font} ${size} 20 ${size > 90 ? 110 : 80} 0 0,0,0,0 ${size > 90 ? "Rg" : size > 48 ? "Rago" : "Rainy"}` });
for (const at of ["0.1 0", "0.13 0", "0.3 0", "0.5 0", "-0.4 0", "0 0.3", "0 0.5", "0 0.6", "0 -0.5", "0 -0.6", "-7.7 -9.4"]) for (const blur of [0, 5]) add(`offset ${at}, blur ${blur}`, `${at} ${blur} 0,0,0,1`);
for (const [name, color, ground] of [["white on black", "255,255,255,1", "0,0,0"], ["white on black, half", "255,255,255,0.5", "0,0,0"], ["black, faint", "0,0,0,0.25", "240,230,210"], ["blue on red", "0,170,255,0.8", "160,30,40"]]) for (const blur of [0, 3, 12]) add(`${name}, blur ${blur}`, `3 3 ${blur} ${color}`, { ground });
for (const blur of [0, 1, 6]) add(`letters over each other, blur ${blur}`, `3 3 ${blur} 0,0,0,0.6`, { text: "bold 44 20 75 -9 0,0,0,0 Moon" });
for (const [scale, at] of [["1.5", "0.3 0.4"], ["2", "0 0"], ["0.75", "0.6 0.2"], ["1.13", "0.5 0.7"]]) for (const blur of [0, 2, 9]) add(`scale ${scale}, blur ${blur}`, `2.3 3.4 ${blur} 0,0,0,1`, { scale: `${scale} ${at}`, text: "poppins 24 20 40 0 0,0,0,0 Hago" });
// With a text over it.
add("two shadows", ["2 2 0 255,60,60,1", "4 4 0 40,90,255,1"], { text: "bold 40 20 75 0 20,20,20,1 Two up" });
add("a glow of three", ["0 0 4 255,255,255,1", "0 0 12 0,200,255,1", "0 0 30 0,120,255,1"], { ground: "8,10,30", text: "bold 40 30 75 0 255,255,255,1 Neon" });
add("an outline of four", ["1 0 0 0,0,0,1", "-1 0 0 0,0,0,1", "0 1 0 0,0,0,1", "0 -1 0 0,0,0,1"], { ground: "90,160,120", text: "bold 34 30 75 0 255,255,255,1 Outline" });
add("under a translucent text", "3 4 5 0,0,0,0.8", { ground: "230,210,170", text: "serifbold 44 20 75 0 200,40,40,0.5 Glass" });
add("cut by the picture", "-30 40 10 0,0,0,1", { text: "bold 60 5 60 0 40,40,40,1 Edges" });

let s = 20261230;
const below = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 4294967296) * n); };
const pick = (a) => a[below(a.length)], part = (from, to, digits) => +(from + (below(1001) / 1000) * (to - from)).toFixed(digits);
const WORDS = ["Sunrise", "Chapter 4", "Wolf & Fox", "AVATAR", "quietly,", "Ny 1987", "Tomorrow", "jazz", "Open 24h", "Fly away", "Fjords", "To Kyoto"];
for (let i = 0; i < 60; i++) {
  const size = 14 + below(40), shadow = () => `${pick([0, 1, 2, 3, 4, -2, part(-6, 8, 1)])} ${pick([0, 1, 2, 4, 6, part(-6, 10, 1)])} ${pick([0, 0, 2, 4, 8, 10, 20, part(0, 40, 1)])} ${below(256)},${below(256)},${below(256)},${pick([1, 0.8, 0.5, 0.3, 0.25])}`;
  add(`title ${i}`, Array.from({ length: pick([1, 1, 1, 2, 3]) }, shadow), { ground: `${below(256)},${below(256)},${below(256)}`, text: `${pick(Object.keys(FONTS))} ${size} ${8 + below(20)} ${50 + below(40)} ${pick([0, 0, 0, 1, -1, 4])} ${below(256)},${below(256)},${below(256)},1 ${pick(WORDS)}` });
}

const browser = await chromium.launch({ args: FLAGS });
const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH }, deviceScaleFactor: 1 });
await page.setContent(`<style>${Object.entries(FONTS).map(([n, f]) => `@font-face{font-family:face-${n};src:url(data:font/ttf;base64,${readFileSync(`fixtures/fonts/${f}.ttf`).toString("base64")})}`).join("")}body{margin:0}#cell{position:relative;width:${WIDE}px;height:${HIGH}px;overflow:hidden}#move{position:absolute;left:0;top:0;width:${WIDE}px;height:${HIGH}px;transform-origin:0 0}#text{position:absolute;white-space:pre;line-height:0}#text b{display:inline-block;width:0;height:0}</style><div id="cell"><div id="move"><div id="text"></div></div></div>`);
await page.evaluate((names) => Promise.all(names.map((n) => document.fonts.load(`32px face-${n}`))), Object.keys(FONTS));
const sheet = new PNG({ width: WIDE * COLUMNS, height: HIGH * Math.ceil(cases.length / COLUMNS) });
for (const [i, [name, ground, scale, line, shadows]] of cases.entries()) {
  const [font, size, x, baseline, spacing, color] = line.split(" "), word = line.split(" ").slice(6).join(" ");
  const real = await page.evaluate(([ground, scale, font, size, x, baseline, spacing, color, word, shadows]) => {
    const [cell, move, text] = ["cell", "move", "text"].map((id) => document.getElementById(id)), [by, right, down] = scale.split(" ");
    cell.style.background = `rgb(${ground})`; move.style.transform = "none"; text.style.cssText = `left:${x}px;top:0;font:${size}px face-${font};line-height:0;letter-spacing:${spacing}px;color:rgba(${color});text-shadow:${shadows.map((s) => { const [a, b, c, d] = s.split(" "); return `${a}px ${b}px ${c}px rgba(${d})`; })}`;
    text.innerHTML = "<b></b>"; text.append(word);
    // The empty box stands on the baseline.
    text.style.top = `${baseline - text.firstChild.getBoundingClientRect().bottom}px`; const at = text.firstChild.getBoundingClientRect().bottom;
    if (scale !== "1 0 0") move.style.transform = `translate(${right}px,${down}px) scale(${by})`;
    return at;
  }, [ground, scale, font, size, x, baseline, spacing, color, word, shadows.split(";")]);
  if (real !== +baseline) throw new Error(`${name}: the baseline is at ${real}`);
  PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, WIDE, HIGH, (i % COLUMNS) * WIDE, Math.floor(i / COLUMNS) * HIGH);
}
console.log(browser.version(), process.arch, cases.length, "cases");
await browser.close();
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/text-shadows.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${OUT}/text-shadows.tsv`, cases.map((c) => `${c.join("\t")}\n`).join(""));
