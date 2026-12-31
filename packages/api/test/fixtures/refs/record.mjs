// Runs cases.mjs in Chrome with react-dom and writes ../../observed-refs.json and src/style-names.ts and src/svg-names.ts. No pixels are compared, only computed styles, attributes and text.
//   node packages/api/test/fixtures/refs/record.mjs path/to/chrome
// Everything here is react, react-dom, esbuild and the browser. Nothing of ours is measured.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { version as react } from "react-dom";

const [chrome] = process.argv.slice(2);
if (chrome === undefined) throw new Error("Give the path of Chrome");
const here = import.meta.dirname;
const folder = mkdtempSync(join(tmpdir(), "blood-video-refs-"));
try {
  const { outputFiles } = await build({ entryPoints: [join(here, "page.mjs")], bundle: true, write: false, format: "iife", define: { "process.env.NODE_ENV": '"production"' } });
  const page = join(folder, "page.html");
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><div id="root"></div><div id="copy"></div><script>${outputFiles[0].text.replaceAll("</script", "<\\/script")}</script>`);
  const run = (...options) => execFileSync(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, ...options], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
  const [, encoded] = /<pre id="out">(.*?)<\/pre>/s.exec(run("--virtual-time-budget=20000", "--dump-dom", `file://${page}`)) ?? [];
  if (encoded === undefined) throw new Error("The page has not finished");
  const { browser, cases, reads, names, spelled, inStyle, svgNames } = JSON.parse(Buffer.from(encoded, "base64").toString());
  const what = `react-dom ${react} in ${browser} on ${process.platform} ${process.arch}. No pixels were compared.`;
  writeFileSync(join(here, "../../observed-refs.json"), `${JSON.stringify({ what, cases, reads: reads.map((read) => JSON.stringify(read)), spelled: spelled.map((one) => JSON.stringify(one)), inStyle: inStyle.join(" "), svgNames: Object.fromEntries(svgNames) }, null, 1)}\n`);
  const lines = names.reduce((all, name) => (all.at(-1).length + name.length < 175 ? all.with(-1, `${all.at(-1)} ${name}`.trim()) : [...all, name]), [""]);
  const head = `// Every style that ${browser} has a name for. Written by test/fixtures/refs/record.mjs, not by hand.`;
  writeFileSync(join(here, "../../../src/style-names.ts"), `${head}\nexport const STYLE_NAMES = \`\n  ${lines.join("\n  ")}\n\`;\n`);
  writeFileSync(join(here, "../../../src/svg-names.ts"), `// Which SVG elements have a part with the name of this attribute, in ${browser}. Written by test/fixtures/refs/record.mjs, not by hand.\nexport const SVG_NAMES = \`\n${svgNames.map(([name, tags]) => `  ${name}: ${tags}`.trimEnd()).join("\n")}\n\`;\n`);
  console.log(what);
  for (const { name, steps } of cases) for (const [at, step] of steps.entries()) if (step.differs) console.log(`${name}, step ${at + 1}: ${JSON.stringify(step)}`);
  for (const read of reads) if (read.length > 3) console.log(JSON.stringify(read));
} finally {
  rmSync(folder, { recursive: true, force: true });
}
