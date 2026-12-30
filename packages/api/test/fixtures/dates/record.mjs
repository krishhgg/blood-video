// Asks Chrome for the texts of cases.mjs and writes ../../observed-dates.json and, for KEPT if there is one, ../../observed-dates-kept.json.
//   node packages/api/test/fixtures/dates/record.mjs path/to/chrome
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
  const { EXPECTED, RANDOM, KEPT = [] } = cases;
  const ALL = [...RANDOM, ...KEPT];
  const textOf = ([at, method, options]) => new Date(at)[method]("en-US", options);
  const said = {
    browser: navigator.userAgent.match(/Chrome\\/\\S+/)[0],
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    expected: EXPECTED.map(textOf),
    same: ALL.every(([at, , options]) => new Intl.DateTimeFormat("en-US", options).format(at) === new Date(at).toLocaleDateString("en-US", options) || !["weekday", "year", "month", "day"].some((name) => name in options)),
    values: JSON.stringify(ALL),
    random: ALL.map(textOf),
  };
  const pre = document.createElement("pre");
  pre.id = "out";
  pre.textContent = btoa(unescape(encodeURIComponent(JSON.stringify(said))));
  document.body.append(pre);
`;
const folder = mkdtempSync(join(tmpdir(), "blood-video-dates-"));
try {
  const { outputFiles } = await build({ stdin: { contents: PAGE, resolveDir: here }, bundle: true, write: false, format: "iife" });
  const page = join(folder, "page.html");
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><body><script>${outputFiles[0].text}</script>`);
  const out = execFileSync(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, "--dump-dom", `file://${page}`], { env: { ...process.env, TZ: "UTC" }, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
  const [, encoded] = /<pre id="out">(.*?)<\/pre>/s.exec(out) ?? [];
  if (encoded === undefined) throw new Error("The page has not finished");
  const { browser, zone, random, values, ...rest } = JSON.parse(Buffer.from(encoded, "base64").toString());
  const cases = await import("./cases.mjs");
  const { EXPECTED, RANDOM, KEPT = [] } = cases;
  if (zone !== "UTC") throw new Error(`Chrome is in the time zone ${zone}`);
  if (JSON.stringify([...RANDOM, ...KEPT]) !== values) throw new Error("Chrome has made other dates than this Node");
  const what = `${browser} on ${process.platform} ${process.arch}`;
  const write = (name, value) => writeFileSync(join(here, "../..", name), `${JSON.stringify(value, null, 1)}\n`);
  write("observed-dates.json", { what, ...rest, random: random.slice(0, RANDOM.length) });
  if (KEPT.length > 0) write("observed-dates-kept.json", { what, random: random.slice(RANDOM.length) });
  console.log(what, JSON.stringify({ same: rest.same }));
  for (const [at, [value, method, options, text]] of EXPECTED.entries()) if (rest.expected[at] !== text) console.log(`${value} ${method} ${JSON.stringify(options)}: expected ${JSON.stringify(text)}, Chrome says ${JSON.stringify(rest.expected[at])}`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
