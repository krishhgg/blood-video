// Records how Chromium shows the pictures in files/.
//
//   node pkg/picture/testdata/capture_files.mjs > pkg/picture/testdata/files.tsv
//
// Run it from the repository root after `npm --prefix tools/reference ci`. Each line has the file's
// name, its width and height, and the SHA-256 of its RGB pixels on a black and on a white page.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--force-device-scale-factor=1", "--force-color-profile=srgb"];
const FOLDER = "pkg/picture/testdata/files";

const browser = await chromium.launch({ headless: true, args: FLAGS });
const page = await browser.newPage({ viewport: { width: 100, height: 100 }, deviceScaleFactor: 1 });
for (const name of readdirSync(FOLDER).sort()) {
  const data = readFileSync(`${FOLDER}/${name}`).toString("base64");
  const type = { png: "png", jpg: "jpeg", webp: "webp", gif: "gif" }[name.split(".")[1]];
  const hashes = [];
  let size;
  for (const back of ["#000", "#fff"]) {
    await page.setContent(`<body style="margin:0;background:${back}"><img style="display:block" src="data:image/${type};base64,${data}">`);
    size = await page.evaluate(async () => {
      const i = document.images[0];
      await i.decode();
      return [i.naturalWidth, i.naturalHeight];
    });
    const shot = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: size[0], height: size[1] }, animations: "disabled" }));
    hashes.push(createHash("sha256").update(shot.data.filter((_, i) => i % 4 !== 3)).digest("hex"));
  }
  console.log([name, ...size, ...hashes].join("\t"));
}
await browser.close();
