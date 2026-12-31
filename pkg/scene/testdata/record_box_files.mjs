// Records which file of a list of families gives the box for an emoji that no font has, for box_files_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_box_files.mjs > pkg/scene/testdata/box-files.tsv
//
// Each line: the files in the order in which they are declared, each with family, name, weight and range; `font-family`;
// `font-weight`; the text; the file whose box is drawn, told by its width; and the height of
// the line in px, with `line-height: normal` and with 1.2. No two of these boxes are equally wide.
// The only font of the computer is Poppins, which has no emoji. If its box is drawn, the line says "computer".
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

const dir = mkdtempSync(join(tmpdir(), "boxes-"));
mkdirSync(join(dir, "fonts"));
copyFileSync(`${REPO}/fixtures/fonts/poppins/Poppins-Regular.ttf`, join(dir, "fonts/Poppins-Regular.ttf"));
writeFileSync(join(dir, "fonts.conf"), `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${dir}/fonts</dir><cachedir>${dir}/cache</cachedir></fontconfig>`);
process.env.FONTCONFIG_FILE = join(dir, "fonts.conf");
const files = { box: "pkg/font/testdata/box.ttf", empty: "pkg/font/testdata/box_empty.ttf", serif: "fixtures/fonts/ptserif/PT_Serif-Web-Regular.ttf" };
const data = Object.fromEntries(Object.entries(files).map(([name, file]) => [name, readFileSync(`${REPO}/${file}`).toString("base64")]));
const ranges = { all: "", latin: "U+0-FF", emoji: "U+1F000-1FFFF", capitals: "U+41-5A", space: "U+20", both: "U+0-FF, U+1F000-1FFFF" };

const browser = await launch(), page = await browser.newPage({ viewport: { width: 1000, height: 200 } });
async function measure(faces, family, weight, text) {
  const css = faces.map(([name, file, w, range]) => `@font-face{font-family:${name};font-weight:${w};src:url(data:font/ttf;base64,${data[file]})${ranges[range] ? `;unicode-range:${ranges[range]}` : ""}}`).join("");
  await page.setContent(`<!doctype html><html lang=en><style>${css}</style><body style="margin:0"><div id=t style="position:absolute;white-space:pre;font:${weight} 100px ${family};font-synthesis:none">${text}</div>`);
  return page.evaluate(async () => {
    await Promise.all([...document.fonts].map((f) => f.load())); await document.fonts.ready;
    const node = document.getElementById("t").firstChild, at = node.data.indexOf("👋"), r = document.createRange(); r.setStart(node, at); r.setEnd(node, at + 2);
    const box = node.parentNode, width = r.getBoundingClientRect().width, normal = box.getBoundingClientRect().height;
    box.style.lineHeight = "1.2";
    return { width, normal, set: box.getBoundingClientRect().height };
  });
}
const own = { computer: (await measure([], "Poppins", 400, "👋")).width };
for (const name of Object.keys(files)) own[name] = (await measure([["F", name, 400, "all"]], "F", 400, "👋")).width;
if (new Set(Object.values(own)).size !== 4) throw new Error(`Boxes with the same width: ${JSON.stringify(own)}`);

const cases = [], names = Object.keys(files), kinds = Object.keys(ranges);
// Two files in one family, with every pair of ranges, and three with some.
for (const a of kinds) for (const b of kinds) cases.push([[["F", "box", 400, a], ["F", "serif", 400, b]], "F", 400]);
for (const [a, b, c] of [["latin", "emoji", "space"], ["space", "latin", "emoji"], ["emoji", "space", "latin"], ["emoji", "capitals", "all"], ["capitals", "emoji", "emoji"], ["all", "latin", "emoji"], ["emoji", "all", "capitals"]]) for (const o of [[0, 1, 2], [2, 0, 1]]) cases.push([[a, b, c].map((r, i) => ["F", names[o[i]], 400, r]), "F", 400]);
// A second family, and a first one that is not there.
for (const a of kinds) for (const b of ["all", "emoji", "latin"]) for (const family of ["F, G", "G, F", "Missing, F, G"]) cases.push([[["F", "box", 400, a], ["G", "serif", 400, b]], family, 400]);
for (const family of ["Missing, G", "Poppins, G", "G, Poppins", "Missing"]) cases.push([[["G", "serif", 400, "all"]], family, 400]);
// Weights.
for (const weight of [400, 700]) for (const a of ["all", "latin", "emoji"]) cases.push([[["F", "box", 400, "all"], ["F", "serif", 700, a]], "F", weight], [[["F", "serif", 700, "all"], ["F", "box", 400, a]], "F", weight]);
for (const [faces, family, weight] of cases) for (const text of ["👋", "A 👋A"]) {
  const { width: got, normal, set } = await measure(faces, family, weight, text), who = Object.keys(own).filter((name) => Math.abs(own[name] - got) < 0.02);
  console.log([faces.map((f) => f.join(" ")).join("; "), family, weight, text, who[0] ?? `? ${got}`, normal, set].join("\t"));
}
await browser.close();
rmSync(dir, { recursive: true, force: true });
