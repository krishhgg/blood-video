// Asks Chrome, and writes ../../observed-url.json.
//   node packages/api/test/fixtures/url/record.mjs path/to/chrome [--check [seed]]
// Without a path it writes what we answer, as the expectation before a recording. --check only compares with what is written down, and `seed` is for
// other addresses than those that our rules were made with.
import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual, promisify } from "node:util";
import { answerTo, CASES, mixed, names, PROGRAMS } from "./cases.mjs";

const target = join(import.meta.dirname, "../../observed-url.json");
const [chrome, check, seed = "2"] = process.argv.slice(2);
const { URL } = await import("../../../src/url.ts");
/** Our answer, or null for an address that we refuse. */
const ours = (one) => {
  try {
    return answerTo(one, URL);
  } catch (error) {
    if (error.name !== "Refusal") throw error;
    return null;
  }
};
const write = (browser, answers) => writeFileSync(target, `${JSON.stringify({ browser, answers }, null, 1)}\n`);
if (chrome === undefined) {
  write("none, what we expect", CASES.map(ours));
  process.exit();
}
/** More than are written down. */
const more = [...mixed(Number(seed)).take(60_000), ...names(Number(seed)).take(20_000)];
const inPage = (cases, programs) => {
  const text = JSON.stringify({ answers: cases.map((one) => answerTo(one, window.URL)), said: programs.map((code) => (0, eval)(code)) });
  document.body.textContent = btoa(text.replace(/[^\0-\x7f]/g, (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`));
};
const folder = mkdtempSync(join(tmpdir(), "blood-video-url-"));
try {
  const data = (value) => JSON.stringify(value).replaceAll("<", "\\u003c");
  writeFileSync(join(folder, "page.html"), `<!doctype html><meta charset="utf-8"><body><script>"use strict";${answerTo};(${inPage})(${data([...CASES, ...more])}, ${data(PROGRAMS.map(([code]) => code))})</script>`);
  const { stdout } = await promisify(execFile)(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, "--dump-dom", `file://${folder}/page.html`], { maxBuffer: 1 << 28 });
  const { answers, said } = JSON.parse(Buffer.from(/<body>([\w+/=]+)<\/body>/.exec(stdout)[1], "base64").toString());
  const browser = `${execFileSync(chrome, ["--version"], { encoding: "utf8" }).trim()} on ${process.platform} ${process.arch}`;
  const all = [...CASES, ...more].map((one, at) => ({ one, theirs: answers[at], ours: ours(one) }));
  const wrong = (from, to) => all.slice(from, to).filter(({ theirs, ours }) => ours !== null && ours !== theirs);
  const count = (from, to) => `${to - from - wrong(from, to).length - all.slice(from, to).filter(({ ours }) => ours === null).length} of ${to - from} as ours, ${all.slice(from, to).filter(({ ours }) => ours === null).length} refused`;
  console.log(`${browser}\nchosen and written down: ${count(0, CASES.length)}\nmore: ${count(CASES.length, all.length)}`);
  for (const { one, theirs, ours } of wrong(0, all.length).sort((a, b) => a.one[0].length - b.one[0].length).slice(0, 40)) console.log(`${JSON.stringify(one)}\n  ours   ${JSON.stringify(ours)}\n  theirs ${JSON.stringify(theirs)}`);
  PROGRAMS.forEach(([code, expected], at) => isDeepStrictEqual(said[at], expected) || console.log(`${code}\n  expected ${JSON.stringify(expected)}\n  got      ${JSON.stringify(said[at])}`));
  if (check === "--check") console.log("the file:", JSON.stringify(JSON.parse(readFileSync(target, "utf8")).answers) === JSON.stringify(answers.slice(0, CASES.length)) ? "the same" : "not the same");
  else write(browser, answers.slice(0, CASES.length));
} finally {
  rmSync(folder, { recursive: true, force: true });
}
