// Runs page.mjs in Chrome with react-dom and writes ../../observed-mutations.json.
//   node packages/api/test/fixtures/mutations/record.mjs path/to/chrome
// Everything here is react, react-dom, esbuild and the browser. Nothing of ours is measured.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { version as react } from "react-dom";
import { HIDDEN } from "./hidden.mjs";
import { SCENES } from "./scenes.mjs";
import { CHILDREN } from "./children.mjs";

const [chrome] = process.argv.slice(2);
if (chrome === undefined) throw new Error("Give the path of Chrome");
const here = import.meta.dirname;
const folder = mkdtempSync(join(tmpdir(), "blood-video-mutations-"));
try {
  const { outputFiles } = await build({ entryPoints: [join(here, "page.mjs")], bundle: true, write: false, format: "esm", define: { "process.env.NODE_ENV": '"production"' } });
  const page = join(folder, "page.html");
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><div id="root"></div><script type="module">${outputFiles[0].text.replaceAll("</script", "<\\/script")}</script>`);
  const html = execFileSync(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, "--virtual-time-budget=20000", "--dump-dom", `file://${page}`], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
  const [, encoded] = /<pre id="out">(.*?)<\/pre>/s.exec(html) ?? [];
  if (encoded === undefined) throw new Error("The page has not finished");
  const { browser, steps, hidden, scenes, children } = JSON.parse(Buffer.from(encoded, "base64").toString());
  const what = `react-dom ${react} in ${browser} on ${process.platform} ${process.arch}`;
  const lines = (of) => Object.entries(of).map(([name, value]) => `  ${JSON.stringify(name)}: ${JSON.stringify(value)}`).join(",\n");
  writeFileSync(join(here, "../../observed-mutations.json"), `{\n "what": ${JSON.stringify(what)},\n "steps": {\n${lines(steps)}\n },\n "hidden": {\n${lines(hidden)}\n },\n "scenes": {\n${lines(scenes)}\n },\n "children": {\n${lines(children)}\n }\n}\n`);
  console.log(what);
  for (const [what, all, found] of [["scenes", SCENES, scenes], ["hidden elements", HIDDEN, hidden]]) {
    const other = Object.entries(all).filter(([name, { expected }]) => JSON.stringify(found[name]) !== JSON.stringify(expected));
    console.log(`${Object.keys(all).length - other.length} of ${Object.keys(all).length} ${what} as expected`);
    for (const [name, { expected }] of other) console.log(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(found[name])}`);
  }
  const unlike = CHILDREN.filter(({ name, own, below }) => JSON.stringify(children[name]) !== JSON.stringify({ own, below }));
  console.log(`${CHILDREN.length - unlike.length} of ${CHILDREN.length} changes of children as expected`);
  for (const { name, own, below } of unlike) console.log(`${name}: expected ${JSON.stringify({ own, below })}, got ${JSON.stringify(children[name])}`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
