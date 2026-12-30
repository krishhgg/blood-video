// Checks styles.ts in Chrome: a page with a box for each line of UNSEEN looks as one without, and each line of SEEN changes the picture.
//   node packages/api/test/fixtures/body/record.mjs path/to/chrome
// No package is loaded, and nothing of ours is measured.
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { SEEN, TOO_CAREFUL, UNSEEN as ALLOWED } from "./styles.ts";

const UNSEEN = [...ALLOWED, TOO_CAREFUL];
const [chrome] = process.argv.slice(2);
if (chrome === undefined) throw new Error("Give the path of Chrome");
const folder = mkdtempSync(join(tmpdir(), "blood-video-body-"));
let count = 0;
async function look(sheet, boxes) {
  const name = join(folder, String(count++));
  writeFileSync(`${name}.html`, `<!doctype html><style>body { margin: 0; color: red } p { margin: 40px } ${sheet}</style><p>x</p>${boxes}`);
  await promisify(execFile)(chrome, ["--headless", "--no-sandbox", "--disable-gpu", "--window-size=200,200", `--user-data-dir=${name}`, `--screenshot=${name}.png`, `file://${name}.html`]);
  return readFileSync(`${name}.png`, "base64");
}
const PLACE = "position: fixed; top: 10px; left: 10px; width: 50px; height: 50px;";
try {
  const empty = await look("", "");
  const own = await look("", UNSEEN.map((style) => `<div style="${PLACE}${style}"></div>`).join(""));
  const ruled = await look(UNSEEN.map((style, at) => `#b${at} { ${style} }`).join("\n"), UNSEEN.map((_, at) => `<div id="b${at}" style="${PLACE}"></div>`).join(""));
  console.log(`${UNSEEN.length} styles: ${own === empty ? "unseen" : "SEEN"} in the style, ${ruled === empty ? "unseen" : "SEEN"} from a sheet`);
  for (const rule of SEEN) if ((await look(rule, `<div id="box" style="${PLACE}"></div>`)) === empty) console.log(`not seen: ${rule}`);
  console.log(`${SEEN.length} rules that are seen`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
