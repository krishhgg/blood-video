// Runs cases.mjs in Chrome with react-dom and writes ../../observed-fields.json. No pixels are compared.
//   node packages/api/test/fixtures/fields/record.mjs path/to/chrome
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { version as react } from "react-dom";

const [chrome] = process.argv.slice(2);
if (chrome === undefined) throw new Error("Give the path of Chrome");
const here = import.meta.dirname;
const folder = mkdtempSync(join(tmpdir(), "blood-video-fields-"));
try {
  const { outputFiles } = await build({ entryPoints: [join(here, "page.mjs")], bundle: true, write: false, format: "iife", define: { "process.env.NODE_ENV": '"production"' } });
  const page = join(folder, "page.html");
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><script>addEventListener("load", () => { ${outputFiles[0].text.replaceAll("</script", "<\\/script")} });</script>`);
  const html = execFileSync(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, "--virtual-time-budget=5000", "--dump-dom", `file://${page}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const [, encoded] = /<pre id="out">(.*?)<\/pre>/s.exec(html) ?? [];
  if (encoded === undefined) throw new Error("The page has not finished");
  const { browser, seen } = JSON.parse(Buffer.from(encoded, "base64").toString());
  const what = `react-dom ${react} in ${browser} on ${process.platform} ${process.arch}. No pixels were compared.`;
  writeFileSync(join(here, "../../observed-fields.json"), `{ "what": ${JSON.stringify(what)}, "seen": [\n  ${seen.map((one) => JSON.stringify(one)).join(",\n  ")}\n] }\n`);
  console.log(what);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
