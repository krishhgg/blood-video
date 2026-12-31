// Records which font Chromium takes for a character with U+FE0F or U+FE0E behind it, with five sets of installed fonts, and compares rules.mjs with it.
//
//   npm --prefix tools/reference ci
//   node pkg/sysfont/testdata/record_selectors.mjs FONTS OUT
//
// FONTS is a folder with the font files. It needs the programs of fontconfig and no installed font. Writes OUT/selectors.json. No font file is copied.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { environment, launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";
import { choose, UNSURE } from "./rules.mjs";

const folder = realpathSync(process.argv[2]);
mkdirSync(process.argv[3], { recursive: true });
const out = realpathSync(process.argv[3]);
const files = readdirSync(folder).filter((file) => file.endsWith(".ttf")).sort();
const SETS = {
  all: files,
  "no pictures": files.filter((file) => !/Emoji/.test(file)),
  "no DejaVu": files.filter((file) => !/DejaVu/.test(file)),
  "DejaVu and pictures": files.filter((file) => /DejaVu|Emoji/.test(file)),
  "DejaVu Sans, Symbola and pictures": files.filter((file) => /DejaVuSans|Symbola|Emoji/.test(file)),
};
const CHARACTERS = [..."❤☀✔⚠ℹ☎✂⌨❄™©‼👋😄⌚⚡⬅0"];
const LISTS = ["Poppins", "serif", "sans-serif", "monospace", "'Noto Color Emoji', Poppins", "Symbola", "'DejaVu Sans'", "Poppins, emoji"];
const KINDS = [[undefined, ""], ["picture", "\uFE0F"], ["outline", "\uFE0E"]];
const poppins = `${REPO}/fixtures/fonts/poppins/Poppins-Regular.ttf`;
const PRINT = "%{family}\t%{postscriptname}\t%{file}\t%{index}\t%{weight}\t%{slant}\t%{color}\t%{fontformat}\t%{charset}\n";

const characters = {}, known = new Map();
function read(line) {
  const [families, name, path, index, weight, slant, color, format, charset] = line.split("\t");
  if (!path) return null;
  const file = basename(path);
  if (!known.has(file)) {
    const ranges = charset.split(" ").filter(Boolean).map((part) => part.split("-").map((x) => parseInt(x, 16)));
    characters[file] = CHARACTERS.filter((c) => ranges.some(([low, high = low]) => c.codePointAt(0) >= low && c.codePointAt(0) <= high)).join("");
    known.set(file, { families: families.split(","), name, file, index: +index, weight: +weight, slant: +slant, color: color === "True", format });
  }
  // The first line read is that of fc-list, with the slant in the file.
  return known.get(file);
}
const has = (font, c) => characters[font.file].includes(c);

/** What Chromium chooses for each row, all on one page. */
async function ask(rows) {
  const browser = await launch(), page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8"><style>@font-face { font-family: Poppins; src: url(data:font/ttf;base64,${readFileSync(poppins, "base64")}) }
    body { columns: 12; font-size: 20px } p { margin: 0 }</style><body></body></html>`);
  await page.evaluate(async (rows) => {
    await document.fonts.load("20px Poppins");
    for (const { family, weight, style, text } of rows) {
      const p = document.createElement("p");
      Object.assign(p.style, { fontFamily: family, fontWeight: weight, fontStyle: style });
      p.textContent = text;
      document.body.append(p);
    }
  }, rows);
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument");
  const { nodeIds } = await session.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "p" });
  const got = await Promise.all(nodeIds.map((nodeId) => session.send("CSS.getPlatformFontsForNode", { nodeId })));
  const about = await environment(browser);
  await browser.close();
  return { about, names: got.map(({ fonts }) => fonts.map((font) => font.postScriptName.replaceAll(" ", "")).sort().join("+")) };
}

const sets = [];
let about;
for (const [set, list] of Object.entries(SETS)) {
  const own = `${out}/${set.replaceAll(/\W+/g, "-")}`;
  mkdirSync(`${own}/fonts`, { recursive: true });
  for (const file of list) symlinkSync(`${folder}/${file}`, `${own}/fonts/${file}`);
  writeFileSync(`${own}/fonts.conf`, `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd"><fontconfig><dir>${own}/fonts</dir><cachedir>${own}/cache</cachedir><include ignore_missing="yes">/etc/fonts/conf.d</include></fontconfig>`);
  process.env.FONTCONFIG_FILE = `${own}/fonts.conf`;
  const run = (program, ...args) => execFileSync(program, args, { encoding: "utf8", maxBuffer: 1 << 28 }).split("\n").filter(Boolean).map(read);
  const fonts = run("fc-list", "-f", PRINT), answers = {};
  const system = {
    match: (pattern) => (answers[pattern] ??= run("fc-match", "-f", PRINT, pattern)[0] ?? null),
    sorted: run("fc-match", "-s", "-f", PRINT, ":scalable=true"),
    emoji: run("fc-match", "-s", "-f", PRINT, "emoji:scalable=true"),
    fonts,
  };
  const project = { poppins: read(execFileSync("fc-query", ["-f", PRINT, poppins], { encoding: "utf8", maxBuffer: 1 << 28 }).trim()) };
  const rows = LISTS.flatMap((family) => [400, 700].flatMap((weight) => ["normal", "italic"].flatMap((style) => KINDS.map(([kind, selector]) => ({ family, weight, style, kind, selector })))));
  const { about: now, names } = await ask(rows.flatMap((row) => CHARACTERS.map((c) => ({ ...row, text: c + row.selector }))));
  about = now;
  const counts = { right: 0, "no claim": 0, WRONG: 0 };
  rows.forEach((row, at) => {
    row.chosen = names.slice(at * CHARACTERS.length, (at + 1) * CHARACTERS.length);
    CHARACTERS.forEach((text, i) => {
      const font = choose({ ...row, text }, project, system, has);
      const result = font === UNSURE ? "no claim" : (font?.name ?? "") === row.chosen[i] ? "right" : "WRONG";
      counts[result]++;
      if (result === "WRONG") console.log(set, row.family, row.weight, row.style, row.kind, text, "Chromium", row.chosen[i], "rules", font?.name);
    });
  });
  console.log(`${set}: ${JSON.stringify(counts)}`);
  if (counts.WRONG > 0) process.exitCode = 1;
  const filesOf = (list) => list.map((font) => font.file);
  sets.push({ name: set, fonts: filesOf(fonts), answers: Object.fromEntries(Object.entries(answers).map(([pattern, font]) => [pattern, font?.file ?? null])), sorted: filesOf(system.sorted), emoji: filesOf(system.emoji), rows: rows.map(({ selector, ...row }) => row) });
}
const { platform, arch, linux, node, playwright, browser, flags } = about;
const sum = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const lines = (list) => `[\n${list.map((x) => `    ${JSON.stringify(x)}`).join(",\n")}\n  ]`;
// Rows have the number of a name in `names`, one for each character.
const names = [...new Set(sets.flatMap((set) => set.rows.flatMap((row) => row.chosen)))];
writeFileSync(`${out}/selectors.json`, `{
  "environment": ${JSON.stringify({ platform, arch, linux, node, playwright, browser, flags })},
  "text": ${JSON.stringify(CHARACTERS.join(""))},
  "names": ${JSON.stringify(names)},
  "fonts": ${lines([...known.values()].map((font) => ({ ...font, characters: characters[font.file], sha256: sum(font.file === basename(poppins) ? poppins : `${folder}/${font.file}`) })))},
  "sets": [\n${sets.map(({ rows, ...set }) => `    ${JSON.stringify(set).slice(0, -1)},"rows":[\n${rows.map((row) => `      ${JSON.stringify({ ...row, chosen: row.chosen.map((name) => names.indexOf(name)) })}`).join(",\n")}\n    ]}`).join(",\n")}
  ]
}\n`);
