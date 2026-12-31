// Records which fonts of the computer Chromium chooses, and what fontconfig answers to the questions of rules.mjs.
//
//   npm --prefix tools/reference ci
//   node pkg/sysfont/testdata/record_choices.mjs NAME OUT
//
// It needs the programs of fontconfig (fc-list, fc-match, fc-query). FONTCONFIG_FILE chooses another set of fonts than the computer's.
// Writes OUT/NAME.json with the fonts, the answers and the choices, and OUT/NAME.png with a picture of the page. No font file is copied.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { environment, launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";
import { QUESTIONS } from "./questions.mjs";
import { chooseAll, isChosen, UNSURE, waysToMake } from "./rules.mjs";

const [name, out] = process.argv.slice(2);
const run = (program, ...args) => execFileSync(program, args, { encoding: "utf8", maxBuffer: 1 << 28 });
const sums = new Map();
const sumOf = (file) => sums.get(file) ?? sums.set(file, createHash("sha256").update(readFileSync(file)).digest("hex")).get(file);

/** Whether a slanted font does not say so in its file: neither in `macStyle` of its table `head` nor in `fsSelection` of `OS/2` (OpenType). */
function isUnmarked(file, index, slant, format) {
  if (!(slant > 0) || (format !== "TrueType" && format !== "CFF")) return false;
  const b = readFileSync(file), start = b.toString("latin1", 0, 4) === "ttcf" ? b.readUInt32BE(12 + 4 * (index & 0xffff)) : 0;
  const tables = Object.fromEntries(Array.from({ length: b.readUInt16BE(start + 4) }, (_, i) => start + 12 + 16 * i).map((at) => [b.toString("latin1", at, at + 4), b.readUInt32BE(at + 8)]));
  return (b.readUInt16BE(tables.head + 44) & 2) === 0 && (b.readUInt16BE(tables["OS/2"] + 62) & 1) === 0;
}

// The weight and slant in the file. fc-match prints others if its settings slant a font artificially.
const own = new Map();
const fonts = run("fc-list", "-f", "%{file}\t%{index}\t%{family}\t%{postscriptname}\t%{fontversion}\t%{fontformat}\t%{color}\t%{variable}\t%{weight}\t%{slant}\n").split("\n").filter(Boolean).sort().map((line) => {
  const [file, index, family, postscript, version, format, color, variable, weight, slant] = line.split("\t");
  // A variable font has a range here.
  own.set(`${basename(file)} ${index}`, { weight: +weight, slant: +slant, ...(isUnmarked(file, +index, +slant, format) ? { unmarked: true } : {}) });
  return { file: basename(file), index: +index, families: family.split(","), postscript, weight: +weight, slant: +slant, version: +version / 65536, format, color: color === "True", variable: variable === "True", sha256: sumOf(file) };
});

// What fontconfig says. All questions go through here, so that the recording has every answer that the rules use.
const answers = {}, texts = {};
const inTexts = [...new Set(QUESTIONS.flatMap((q) => [...q.text]))];
const madeOf = Object.fromEntries(inTexts.map((c) => [c, waysToMake(c)]).filter(([, ways]) => ways.length > 0));
const asked = [...new Set([...inTexts, ...Object.values(madeOf).flatMap((ways) => [...ways.join("")])])];
const PRINT = "%{family}\t%{postscriptname}\t%{file}\t%{index}\t%{weight}\t%{slant}\t%{color}\t%{fontformat}\t%{charset}\n";
const read = (line) => {
  const [family, name, file, index, weight, slant, color, format, charset] = line.split("\t");
  if (!file) return null;
  const font = { families: family.split(","), name, file: basename(file), index: +index, ...(own.get(`${basename(file)} ${index}`) ?? { weight: +weight, slant: +slant }), color: color === "True", format };
  const ranges = charset.split(" ").filter(Boolean).map((p) => p.split("-").map((x) => parseInt(x, 16)));
  texts[keyOf(font)] ??= asked.filter((c) => ranges.some(([low, high = low]) => c.codePointAt(0) >= low && c.codePointAt(0) <= high)).join("");
  return font;
};
const keyOf = (font) => `${font.file} ${font.index}`;
const poppins = `${REPO}/fixtures/fonts/poppins/Poppins-Regular.ttf`;
const project = { poppins: read(run("fc-query", "-f", PRINT, poppins).trim()) };
const inOrder = (pattern) => run("fc-match", "-s", "-f", PRINT, pattern).split("\n").filter(Boolean).map(read);
const system = {
  match: (pattern) => (answers[pattern] ??= read(run("fc-match", "-f", PRINT, pattern).split("\n")[0])),
  sorted: inOrder(":scalable=true"),
  emoji: inOrder("emoji:scalable=true"),
  fonts,
};
const has = (font, c) => texts[keyOf(font)].includes(c);
const expected = QUESTIONS.map((q) => chooseAll(q, project, system, has));

const browser = await launch();
/** What Chromium chooses for each question, all on one page, and a picture of it. */
async function ask(questions, browser) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8"><style>@font-face { font-family: Poppins; src: url(data:font/ttf;base64,${readFileSync(poppins).toString("base64")}) }
    body { margin: 8px; columns: 8; font-size: 20px } p { margin: 0 }</style><body></body></html>`);
  await page.evaluate(async (questions) => {
    await document.fonts.load("20px Poppins");
    for (const q of questions) {
      const p = document.createElement("p");
      p.style.fontWeight = q.weight;
      p.style.fontStyle = q.style;
      p.style.fontFamily = q.family;
      p.textContent = q.text;
      document.body.append(p);
    }
    // The browser knows the glyphs only after it has drawn the page.
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
  }, questions);
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument");
  const { nodeIds } = await session.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "p" });
  if (nodeIds.length !== questions.length) throw new Error("the page does not have all questions");
  const got = await Promise.all(nodeIds.map((nodeId) => session.send("CSS.getPlatformFontsForNode", { nodeId })));
  const picture = await page.screenshot({ fullPage: true });
  await page.close();
  return { picture, chosen: got.map(({ fonts }) => fonts.map((f) => ({ name: f.postScriptName, family: f.familyName, project: f.isCustomFont, glyphs: f.glyphCount }))) };
}
const { picture, chosen } = await ask(QUESTIONS, browser);
const choices = QUESTIONS.map((q, i) => ({ ...q, chosen: chosen[i] }));
// Chromium sometimes gives a text the font of another text on the page. So what the rules do not expect is asked again in a browser without other text.
for (const [i, q] of choices.entries()) {
  if (expected[i] === UNSURE || isChosen(expected[i], q.chosen)) continue;
  const other = await launch();
  q.alone = (await ask([QUESTIONS[i]], other)).chosen[0];
  await other.close();
}
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/${name}.png`, picture);
const { platform, arch, linux, node, playwright, browser: version, flags } = await environment(browser);
const lines = (list) => `[\n${list.map((x) => `    ${JSON.stringify(x)}`).join(",\n")}\n  ]`;
const table = (map) => `{\n${Object.entries(map).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")}\n  }`;
writeFileSync(`${out}/${name}.json`, `{
  "environment": ${JSON.stringify({ platform, arch, linux, node, playwright, browser: version, flags, fontconfig: execFileSync("sh", ["-c", "fc-match --version 2>&1"], { encoding: "utf8" }).trim() })},
  "fonts": ${lines(fonts)},
  "answers": ${table(answers)},
  "sorted": ${lines(system.sorted)},
  "emoji": ${lines(system.emoji)},
  "project": ${JSON.stringify(project)},
  "characters": ${table(texts)},
  "madeOf": ${table(madeOf)},
  "choices": ${lines(choices)}
}\n`);
await browser.close();
console.log(`${name}: ${fonts.length} fonts, ${choices.length} choices`);
