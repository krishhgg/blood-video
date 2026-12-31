// Records what `text-transform` does with every character of the first four planes of Unicode, for case_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_all_cases.mjs > pkg/scene/testdata/cases-all.tsv
//
// Arguments are the seed and the number of random texts. A line has the first and last character of a range, and what is shown with `capitalize`, `lowercase` and `uppercase`
// of the texts below. `*` is the character itself, and `^` are other letters in its place: those are in cases.tsv for
// the letters whose case we know. The lines after them have a value, a text or a small page, and what is shown, with accents, joiners
// and variants of emoji in all places. Then come names of languages, and which of them have letters of their own.
import { createRequire } from "node:module";
import { resolve } from "node:path";
const { chromium } = createRequire(resolve("tools/reference/package.json"))("playwright");
const texts = { capitalize: "a*b 1*b a *b *1b a*", lowercase: "ΑΣ* ΑΣ*Α Α*Σ *Σ ΑΣ *", uppercase: "a*b" };
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.setContent('<!doctype html><div id="root" lang="en" style="white-space: pre"></div>');
const skipped = new Set([..."ab1ΑΣ \n\r*"].map((c) => c.codePointAt(0)));
let open = null;
const close = () => open && console.log(`${open.from.toString(16)}\t${open.to.toString(16)}\t${open.shown}`);
for (let from = 1; from < 0x40000; from += 2048) {
  const all = Array.from({ length: 2048 }, (_, i) => from + i).filter((c) => !skipped.has(c) && !(c >= 0xd800 && c < 0xe000));
  const shown = await page.evaluate(([all, texts]) => {
    const root = document.getElementById("root");
    root.replaceChildren(...all.flatMap((c) => Object.entries(texts).map(([value, text]) => {
      const div = document.createElement("div");
      div.style.textTransform = value;
      div.textContent = text.replaceAll("*", () => String.fromCodePoint(c));
      return div;
    })));
    const own = [...root.children].map((e) => e.innerText);
    return all.map((c, i) => own.slice(3 * i, 3 * i + 3).map((t) => t.replaceAll(String.fromCodePoint(c), "*").replace(/[^*AaBb1ΑΣασς ]+/gu, "^")).join("\t"));
  }, [all, texts]);
  all.forEach((c, i) => {
    if (open && open.shown === shown[i] && (open.to === c - 1 || [...Array(c - open.to - 1).keys()].every((k) => skipped.has(open.to + 1 + k)))) open.to = c;
    else { close(); open = { from: c, to: c, shown: shown[i] }; }
  });
}
close();

let state = Number(process.argv[2] ?? 11);
const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
const pick = (list) => list[Math.floor(next() * list.length)];
const marks = ["\u0301", "\u0308", "\u00ad", "\u200d", "\u20e3", "\ufe0f", "\u{1f3fd}"];
const latin = ["a", "b", "c", "é", "1", " ", "'", "-", ".", "_", "·", "‧", "\u202f", "❤", "👋", "👩", "中", "★"], greek = ["Α", "Σ", "Σ", "Ο", " ", "'", ".", "-", "1", "❤", "👋", "‧"];
const joined = [];
for (const m of marks) for (const a of ["a", "1", "-", " ", "'", "_", "❤", "a'", "-'"]) for (const b of ["b", "1b", "'b", "-b", " b"]) {
  joined.push(["capitalize", `${a}${m}${b}`], ["capitalize", `x ${a}${m}<span>${b}</span>`], ["capitalize", `x ${a}<span>${m}${b}</span>`], ["capitalize", `x ${a}<span>${m}</span>${b}`]);
}
for (let n = 0; n < Number(process.argv[3] ?? 2500); n++) {
  const [value, list] = pick([["capitalize", latin], ["capitalize", latin], ["lowercase", greek]]);
  let text = "";
  for (let k = 2 + Math.floor(next() * 7); k > 0; k--) text += next() < 0.35 ? pick(marks) : pick(list);
  if (next() < 0.3) text += `<span>${pick(marks)}${pick(list)}${pick(list)}</span>`;
  joined.push([value, text]);
}
const changed = await page.evaluate((joined) => joined.map(([value, html]) => {
  document.getElementById("root").innerHTML = `<div style="text-transform: ${value}">${html}</div>`;
  return document.getElementById("root").innerText;
}), joined);
joined.forEach((j, i) => console.log(`${j.join("\t")}\t${changed[i]}`));

const names = [];
for (const first of ["tr", "az", "el", "lt", "nl", "TR", "Tr", "tur", "en", "de", "aze", "ell", "trx", "t", "x-tr", "i-tr"])
  for (const rest of ["", "-TR", "_TR", "_tr", "-", "_", "--", "__TR", "@x", ".UTF-8", " TR", " ", "/TR", "+TR", ":TR", "1", "-Latn-TR", "_Latn_TR", "-x-y", "_x", "-1", "é", "_tr-TR", "-tr_TR"]) names.push(first + rest);
names.push("", " tr", "_tr", "-tr", "tr\u00a0", "ırk", "ﬁ", "en-tr", "en_tr", "en_TR", "und-TR", "und_TR", "root", "tr_TR_x", "nl_NL", "nl_BE", "el_GR", "lt_LT", "az_AZ", "az_Cyrl_AZ");
const lower = "abcdefghijklmnopqrstuvwxyz";
for (const a of lower) for (const b of lower) names.push(`${a}${b}_XX`);
const own = await page.evaluate((names) => {
  const root = document.getElementById("root");
  const shown = (name) => {
    root.lang = name;
    return ["uppercase", "lowercase", "capitalize"].map((value) => {
      root.innerHTML = `<div style="text-transform: ${value}">ij ijs i ì í ĩ I İ ı Ì J Į ΑΣ ά ή ϊ ΰ ώ η ή ʼn į̇ j̇ οδός</div>`;
      return root.innerText;
    }).join();
  };
  const plain = shown("en");
  return names.filter((name) => shown(name) !== plain);
}, names);
console.log(`names\t${JSON.stringify([...new Set(names)])}`);
console.log(`languages\t${JSON.stringify([...new Set(own)])}`);
await browser.close();
