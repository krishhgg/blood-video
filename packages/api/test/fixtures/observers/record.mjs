// Compares what the scenes say in Chrome, with react-dom, with what is expected. It writes nothing.
//   node packages/api/test/fixtures/observers/record.mjs path/to/chrome
// Everything here is react, react-dom, esbuild and the browser. Nothing of ours is measured.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { INTERSECTION } from "./intersection.mjs";
import { RESIZE } from "./resize.mjs";

const SCENES = { ...RESIZE, ...INTERSECTION };
const [chrome] = process.argv.slice(2);
if (chrome === undefined) throw new Error("Give the path of Chrome");
const folder = mkdtempSync(join(tmpdir(), "blood-video-observers-"));
try {
  const { outputFiles } = await build({ entryPoints: [join(import.meta.dirname, "page.mjs")], bundle: true, write: false, format: "esm", define: { "process.env.NODE_ENV": '"production"' } });
  const page = join(folder, "page.html");
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><body><script type="module">${outputFiles[0].text.replaceAll("</script", "<\\/script")}</script>`);
  const html = execFileSync(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, "--window-size=800,600", "--hide-scrollbars", "--virtual-time-budget=20000", "--dump-dom", `file://${page}`], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
  const [, encoded] = /<pre id="out">(.*?)<\/pre>/s.exec(html) ?? [];
  if (encoded === undefined) throw new Error("The page has not finished");
  const { browser, size, out } = JSON.parse(Buffer.from(encoded, "base64").toString());
  if (size.join() !== "800,600") throw new Error(`The page is ${size.join(" x ")} and not 800 x 600`);
  const wrong = out.filter(([name, said]) => JSON.stringify(said) !== JSON.stringify(SCENES[name].expected));
  console.log(`${browser} on ${process.platform} ${process.arch}: ${out.length - wrong.length} of ${Object.keys(SCENES).length} scenes as expected`);
  for (const [name, said] of wrong) console.log(`${name}\n  expected ${JSON.stringify(SCENES[name].expected)}\n  got      ${JSON.stringify(said)}`);
  if (wrong.length > 0) process.exitCode = 1;
} finally {
  rmSync(folder, { recursive: true, force: true });
}
