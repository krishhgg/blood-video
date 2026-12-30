// Asks Chrome for the texts of cases.mjs and writes ../../observed-numbers.json and, for KEPT, ../../observed-numbers-kept.json.
//   node packages/api/test/fixtures/numbers/record.mjs path/to/chrome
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
  import { EXPECTED, KEPT, RANDOM, WRONG } from "./cases.mjs";
  const ALL = [...RANDOM, ...KEPT];
  const textOf = ([value, options]) => value.toLocaleString("en-US", options);
  const said = {
    browser: navigator.userAgent.match(/Chrome\\/\\S+/)[0],
    expected: EXPECTED.map(textOf),
    wrong: WRONG.map((options) => { try { return textOf([1, options]); } catch (error) { return error.name; } }),
    same: ALL.every(([value, options]) => new Intl.NumberFormat("en-US", options).format(value) === textOf([value, options])),
    values: ALL.map(([value]) => String(value)),
    random: ALL.map(textOf),
  };
  const pre = document.createElement("pre");
  pre.id = "out";
  pre.textContent = btoa(unescape(encodeURIComponent(JSON.stringify(said))));
  document.body.append(pre);
`;
const folder = mkdtempSync(join(tmpdir(), "blood-video-numbers-"));
try {
  const { outputFiles } = await build({ stdin: { contents: PAGE, resolveDir: here }, bundle: true, write: false, format: "iife" });
  const page = join(folder, "page.html");
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><body><script>${outputFiles[0].text}</script>`);
  const out = execFileSync(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, "--dump-dom", `file://${page}`], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
  const [, encoded] = /<pre id="out">(.*?)<\/pre>/s.exec(out) ?? [];
  if (encoded === undefined) throw new Error("The page has not finished");
  const { browser, random, values, ...rest } = JSON.parse(Buffer.from(encoded, "base64").toString());
  const { EXPECTED, KEPT, RANDOM } = await import("./cases.mjs");
  if ([...RANDOM, ...KEPT].some(([value], at) => String(value) !== values[at])) throw new Error("Chrome has made other numbers than this Node");
  const what = `${browser} on ${process.platform} ${process.arch}`;
  const write = (name, value) => writeFileSync(join(here, "../..", name), `${JSON.stringify(value, null, 1)}\n`);
  write("observed-numbers.json", { what, ...rest, random: random.slice(0, RANDOM.length) });
  write("observed-numbers-kept.json", { what, random: random.slice(RANDOM.length) });
  console.log(what, JSON.stringify({ wrong: rest.wrong, same: rest.same }));
  for (const [at, [value, options, text]] of EXPECTED.entries()) if (rest.expected[at] !== text) console.log(`${value} ${JSON.stringify(options)}: expected ${text}, Chrome says ${rest.expected[at]}`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
