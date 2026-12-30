// Compares page-cases.ts with a browser. It writes nothing, because the answers are in page-cases.ts.
//   node packages/api/test/fixtures/computed/record-page.mjs path/to/chrome
// No package is loaded, and nothing of ours is measured. Each case is a page of its own.
import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { PAGE_CASES } from "./page-cases.ts";

const chrome = process.argv[2];
if (chrome === undefined) throw new Error("Give the path of Chrome");

function inPage(cases) {
  const answers = cases.map(({ sheet = "", content }) => {
    const inside = content === undefined ? "" : `<div style="width: ${content[0]}px; height: ${content[1]}px"></div>`;
    document.open();
    document.write(`<!doctype html><html lang="en"><head><style>${sheet}</style></head><body>${inside}</body></html>`);
    document.close();
    const page = document.documentElement;
    const computed = getComputedStyle(page);
    if (computed.getPropertyValue("writing-mode") !== computed.writingMode || computed.getPropertyValue("flex-direction") !== computed.flexDirection) return "getPropertyValue() differs";
    return [computed.writingMode, computed.flexDirection, page.clientWidth, page.clientHeight, innerWidth, innerHeight, document.compatMode];
  });
  document.open();
  document.write(`<!doctype html><body>${btoa(JSON.stringify(answers))}</body>`);
  document.close();
}
const folder = mkdtempSync(join(tmpdir(), "blood-video-computed-"));
try {
  const page = join(folder, "page.html");
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><body><script>"use strict";(${inPage})(${JSON.stringify(Object.values(PAGE_CASES))})</script>`);
  const { stdout } = await promisify(execFile)(chrome, ["--headless", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--window-size=800,600", `--user-data-dir=${join(folder, "profile")}`, "--dump-dom", `file://${page}`], { maxBuffer: 1 << 26 });
  const answers = JSON.parse(Buffer.from(/<body>([\w+/=]+)<\/body>/.exec(stdout)[1], "base64").toString());
  const wrong = [];
  for (const [at, [name, { writingMode = "horizontal-tb", flexDirection = "row", size = [800, 600] }]] of Object.entries(PAGE_CASES).entries()) {
    const [expected, got] = [[writingMode, flexDirection, ...size, 800, 600, "CSS1Compat"], answers[at]].map((one) => JSON.stringify(one));
    if (expected !== got) wrong.push(`${name}: expected ${expected}, got ${got}`);
  }
  const count = Object.keys(PAGE_CASES).length;
  console.log(execFileSync(chrome, ["--version"], { encoding: "utf8" }).trim(), process.platform, process.arch);
  console.log(`${count - wrong.length} of ${count} as expected`, ...wrong.map((line) => `\n${line}`));
  if (wrong.length > 0) process.exitCode = 1;
} finally {
  rmSync(folder, { recursive: true, force: true });
}
