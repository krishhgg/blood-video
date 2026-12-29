// Records how Chromium reads path data, half of it damaged: the length of 1,500 random paths.
//
//   node pkg/svg/testdata/capture_lengths.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes path-lengths.txt, one path in
// each line after its length. The stored file is from Linux arm64.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");

let seed = 20261229;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pick = (list) => list[Math.floor(random() * list.length)];

// A number in one of the ways to write it.
const number = () => {
  const v = random() * 60 - 15;
  return pick([
    () => v.toFixed(0),
    () => v.toFixed(1),
    () => v.toFixed(3),
    () => v.toFixed(2).replace(/^(-?)0\./, "$1."),
    () => (v / 10).toFixed(2) + "e1",
    () => (v * 100).toFixed(0) + "E-2",
    () => "+" + Math.abs(v).toFixed(1),
    () => (v * 10).toFixed(1) + "e-01",
  ])();
};
// Nothing stands between two numbers only where the second one starts with a sign, or both have a point.
const joined = (list) =>
  list.reduce((all, next) => {
    const between = pick([" ", " ", ",", " , ", "\n", "\t ", ""]);
    const clear = /^[-+]/.test(next) || (/\.\d*$/.test(all) && /^\./.test(next));
    return all + (between === "" && !clear ? " " : between) + next;
  });
const arc = () => {
  const [rx, ry, turn, x, y] = [Math.abs(+number()) || 1, Math.abs(+number()) || 2, number(), number(), number()];
  return `${rx.toFixed(2)} ${ry.toFixed(1)} ${turn} ${pick(["0 1 ", "01", "1,0,", "11 ", "00"])}${x} ${y}`;
};
const COUNT = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2 };
const command = () => {
  const letter = pick([..."mllhvcsqtaz"]);
  const written = random() < 0.5 ? letter : letter.toUpperCase();
  if (letter === "z") return written;
  const times = 1 + Math.floor(random() * random() * 4);
  const numbers =
    letter === "a" ? Array.from({ length: times }, arc).join(" ") : joined(Array.from({ length: COUNT[letter] * times }, number));
  return written + pick(["", " "]) + numbers;
};
const damaged = (d) => {
  const i = Math.floor(random() * d.length);
  const [before, after] = [d.slice(0, i), d.slice(i)];
  return pick([
    () => before,
    () => before + pick([..."xe.,,-+#zZL5"]) + after,
    () => before + after.slice(1),
    () => before + pick(["1e999", "5.", "1e39", "..", "\f", "\u000b", " L "]) + after,
  ])();
};

const paths = [];
while (paths.length < 1500) {
  let d = "M" + number() + " " + number();
  const count = 1 + Math.floor(random() * 6);
  for (let i = 0; i < count; i++) d += pick(["", " "]) + command();
  paths.push(paths.length % 2 ? damaged(d) : d);
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.setContent("<svg><path /></svg>");
const lengths = await page.evaluate((paths) => {
  const element = document.querySelector("path");
  return paths.map((d) => {
    element.setAttribute("d", d);
    return element.getTotalLength();
  });
}, paths);
await browser.close();

const escaped = (d) => d.replace(/\n/g, "\\n").replace(/\t/g, "\\t").replace(/\f/g, "\\f").replace(/\u000b/g, "\\v");
writeFileSync("pkg/svg/testdata/path-lengths.txt", paths.map((d, i) => `${lengths[i].toFixed(3)}|${escaped(d)}\n`).join(""));
