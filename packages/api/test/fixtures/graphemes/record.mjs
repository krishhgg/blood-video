// Asks Chrome for the texts of cases.mjs and writes ../../observed-graphemes.json and, for KEPT if there is one, ../../observed-graphemes-kept.json.
//   node packages/api/test/fixtures/graphemes/record.mjs path/to/chrome
// Everything here is esbuild and the browser. Nothing of ours is measured.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";

const [chrome] = process.argv.slice(2);
if (chrome === undefined) throw new Error("Give the path of Chrome");
const here = import.meta.dirname;
const PAGE = `
  import * as cases from "./cases.mjs";
  const { BLOCKS, EXPECTED, look, RANDOM, REFUSED, KEPT = [] } = cases;
  const ALL = [...RANDOM, ...KEPT];
  const inLanguage = (language) => { const segmenter = new Intl.Segmenter(language); return (text) => Array.from(segmenter.segment(text), ({ index }) => index); };
  const boundaries = inLanguage(undefined);
  const random = ALL.map((text) => boundaries(text).join(" "));
  const said = {
    browser: navigator.userAgent.match(/Chrome\\/\\S+/)[0],
    expected: EXPECTED.map((parts) => boundaries(parts.join("")).join(" ")),
    // Whether the language decides anything.
    languages: Object.fromEntries(["en", "de", "fi", "el", "ja", "ko", "th", "hi", "ar"].map((language) => [language, ALL.map((text) => inLanguage(language)(text).join(" ")).join() === random.join()])),
    blocks: BLOCKS.map((block) => look(block, boundaries, (c) => REFUSED.test(c)).join(" ")),
    // JSON writes a half of a pair as an escape, so nothing is lost.
    values: JSON.stringify(ALL),
    random,
  };
  const pre = document.createElement("pre");
  pre.id = "out";
  pre.textContent = btoa(unescape(encodeURIComponent(JSON.stringify(said))));
  document.body.append(pre);
`;
const folder = mkdtempSync(join(tmpdir(), "blood-video-graphemes-"));
try {
  const { outputFiles } = await build({ stdin: { contents: PAGE, resolveDir: here }, bundle: true, write: false, format: "iife" });
  const page = join(folder, "page.html");
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><body><script>${outputFiles[0].text}</script>`);
  const out = execFileSync(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, "--dump-dom", `file://${page}`], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
  const [, encoded] = /<pre id="out">(.*?)<\/pre>/s.exec(out) ?? [];
  if (encoded === undefined) throw new Error("The page has not finished");
  const { browser, random, values, ...rest } = JSON.parse(Buffer.from(encoded, "base64").toString());
  const cases = await import("./cases.mjs");
  const { EXPECTED, RANDOM, KEPT = [] } = cases;
  if (JSON.stringify([...RANDOM, ...KEPT]) !== values) throw new Error("Chrome has made other texts than this Node");
  const what = `${browser} on ${process.platform} ${process.arch}`;
  const write = (name, value) => writeFileSync(join(here, "../..", name), `${JSON.stringify(value, null, 1)}\n`);
  write("observed-graphemes.json", { what, ...rest, random: random.slice(0, RANDOM.length) });
  if (KEPT.length > 0) write("observed-graphemes-kept.json", { what, random: random.slice(RANDOM.length) });
  console.log(what, JSON.stringify(rest.languages));
  for (const [at, parts] of EXPECTED.entries()) {
    let index = 0;
    const ours = parts.map((part) => (index += part.length) - part.length).join(" ");
    if (ours !== rest.expected[at]) console.log(`${JSON.stringify(parts)}: expected ${ours}, Chrome says ${rest.expected[at]}`);
  }
} finally {
  rmSync(folder, { recursive: true, force: true });
}
