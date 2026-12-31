// Records where a line may break beside each symbol and emoji, for break_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_break_kinds.mjs > pkg/scene/testdata/break-kinds.tsv
//
// Every code point of three ranges takes the place of the "C" in each of the texts below. Each text is in a box without width, so that it breaks
// wherever it can. The second line of the file has the texts. After it, a line has the first and the last of a run of code points with the same
// answers, and for each text the places where its lines start, counted in characters. "z" stands before them if a character has no width.
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

const ranges = [[0x2300, 0x23ff], [0x2600, 0x2bff], [0x1f000, 0x1fbff]];
const kinds = [..."!\"#$%'([)-/0<?@|\u00a0\u00a1\u00a3\u00a7\u00ab\u2013\u2014\u2026a+\\\u20ac\u00b0\u2116\u2032\u00bb\u201c\u201d"];
const texts = [
  ...kinds.map((k) => `${k}C`), ...kinds.map((k) => `C${k}`), "CC", "aCa", "0C0", "a CC a", "(C)", "C(C)", "1 C1", "1)C", "1.C", "C(1", "C(a", "C(.1", "C\u201e1",
  "a-C", "1-C", "(-C", "\u00a0-C", "C-1", "C-C", "a\u2013C", "(\u2013C", "C\u2013C", "C\u2014C", "C\u2026C", "C/C", "C!C", "C,C", "C:C1", "C$1",
  // Quotes, straight and curly, between two of them, or only beside one.
  "C\u201dC", "C\u201cC", "C\u2019C", "C\u2018C", "C\u00bbC", "C\u00abC", "C\"C", "C'C", "a\u201dC", "C\u201da", "C\u201ca", "a\u201cC", "C\u201d", "\u201cC", "C\u201d C", "C \u201dC", "C\u201d\u201cC", "C\u2019s",
  // The same character beside three others that the ranges have: a wide one, one that is not wide, and one that goes with letters.
  ..."👋☀✨✔".split(/(?:)/u).flatMap((o) => [`C${o}`, `${o}C`, `${o}\u201dC`, `C\u201d${o}`, `C\u201c${o}`, `${o}\u201cC`]),
  // Not taken as plain text: skin tones, joiners and selectors.
  "C\u{1f3fd}", "C\u{1f3fd}C", "C\u200dC", "C\ufe0fC",
];
const browser = await launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(`${REPO}/fixtures/layout/text-breaks.html`).href);
await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load())));
const record = (codes) => page.evaluate(([codes, texts]) => {
  document.documentElement.lang = "en";
  const boxes = codes.flatMap((code) => texts.map((text) => {
    const box = document.createElement("div");
    box.style.cssText = "position: absolute; width: 0; font: 20px/20px Poppins; font-kerning: none";
    box.textContent = text.replaceAll("C", String.fromCodePoint(code));
    return box;
  }));
  document.body.replaceChildren(...boxes);
  const range = document.createRange();
  const answers = boxes.map((box) => {
    let [at, n, y, isThin] = [0, 0, null, false];
    const starts = [];
    for (const char of box.textContent) {
      range.setStart(box.firstChild, at);
      range.setEnd(box.firstChild, (at += char.length));
      const rect = [...range.getClientRects()].filter((r) => r.width > 0).at(-1);
      if (rect && char !== " ") {
        if (y !== null && rect.y > y + 1) starts.push(n);
        y = rect.y;
      } else if (char !== " ") isThin = true;
      n += 1;
    }
    return (isThin ? "z" : "") + starts.join(",");
  });
  return codes.map((_, k) => answers.slice(k * texts.length, (k + 1) * texts.length).join(";"));
}, [codes, texts]);

const runs = [];
for (const [first, last] of ranges) {
  for (let at = first; at <= last; at += 40) {
    const codes = Array.from({ length: Math.min(40, last - at + 1) }, (_, i) => at + i);
    (await record(codes)).forEach((answer, i) => {
      const run = runs.at(-1);
      if (run?.answer === answer && run.last === codes[i] - 1) run.last = codes[i];
      else runs.push({ first: codes[i], last: codes[i], answer });
    });
  }
}
console.log(`# Chromium ${browser.version()}`);
console.log(texts.join("\t"));
for (const { first, last, answer } of runs) console.log(`${first.toString(16).toUpperCase()}\t${last.toString(16).toUpperCase()}\t${answer}`);
await browser.close();
