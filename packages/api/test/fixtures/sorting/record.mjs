// Asks Chrome for the texts of cases.mjs and writes ../../observed-sorting.json and, for KEPT if there is one, ../../observed-sorting-kept.json.
//   node packages/api/test/fixtures/sorting/record.mjs path/to/chrome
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
  const { CHARACTERS, EXPECTED, RANDOM, KEPT = [] } = cases;
  const ALL = [...RANDOM, ...KEPT];
  const resultOf = ([a, b, options]) => new Intl.Collator("en", options).compare(a, b);
  const said = {
    browser: navigator.userAgent.match(/Chrome\\/\\S+/)[0],
    expected: EXPECTED.map(resultOf),
    // Each group has the characters that differ at most in being small or capital.
    order: [...Map.groupBy([...CHARACTERS].sort(new Intl.Collator("en").compare), (c) => CHARACTERS.findIndex((other) => new Intl.Collator("en", { sensitivity: "base" }).compare(c, other) === 0)).values()].map((group) => group.join("")),
    same: ALL.every(([a, b, options]) => a.localeCompare(b, "en", options) === resultOf([a, b, options])),
    values: JSON.stringify(ALL),
    random: ALL.map(resultOf),
  };
  const pre = document.createElement("pre");
  pre.id = "out";
  pre.textContent = btoa(unescape(encodeURIComponent(JSON.stringify(said))));
  document.body.append(pre);
`;
const folder = mkdtempSync(join(tmpdir(), "blood-video-sorting-"));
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
  if (JSON.stringify([...RANDOM, ...KEPT]) !== values) throw new Error("Chrome has made other names than this Node");
  const what = `${browser} on ${process.platform} ${process.arch}`;
  const write = (name, value) => writeFileSync(join(here, "../..", name), `${JSON.stringify(value, null, 1)}\n`);
  write("observed-sorting.json", { what, ...rest, random: random.slice(0, RANDOM.length).join(" ") });
  if (KEPT.length > 0) write("observed-sorting-kept.json", { what, random: random.slice(RANDOM.length).join(" ") });
  console.log(what, JSON.stringify({ same: rest.same }));
  for (const [at, [a, b, options, result]] of EXPECTED.entries()) if (rest.expected[at] !== result) console.log(`${JSON.stringify([a, b, options])}: expected ${result}, Chrome says ${rest.expected[at]}`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
