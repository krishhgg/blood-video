import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { test } from "node:test";

const root = join(import.meta.dirname, "..");
const read = (...path) => readFileSync(join(root, ...path));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

const sums = read("fonts", "SHA256SUMS")
  .toString()
  .trim()
  .split("\n")
  .map((line) => line.split(/\s+/));

test("every font and licence file matches SHA256SUMS", () => {
  assert.equal(sums.length, 6);
  for (const [hash, path] of sums) assert.equal(sha256(read("fonts", path)), hash, path);
});

test("the title card carries the same font and licence files", () => {
  const copied = new Map(
    sums.map(([hash, path]) => [{ "poppins/OFL.txt": "OFL-Poppins.txt", "ptserif/OFL.txt": "OFL-PTSerif.txt" }[path] ?? basename(path), hash]),
  );
  assert.deepEqual(readdirSync(join(root, "title-card/public/fonts")).sort(), [...copied.keys()].sort());
  for (const [file, hash] of copied) assert.equal(sha256(read("title-card/public/fonts", file)), hash, file);
});

test("the harbour notes carry the same Poppins files, licence and lantern", () => {
  const copied = { "fonts/Poppins-Regular.ttf": "fonts/poppins/Poppins-Regular.ttf", "fonts/Poppins-Bold.ttf": "fonts/poppins/Poppins-Bold.ttf", "fonts/OFL-Poppins.txt": "fonts/poppins/OFL.txt", "lantern.png": "layout/lantern.png" };
  assert.deepEqual(readdirSync(join(root, "harbour-notes/public/fonts")).length, 3);
  for (const [file, source] of Object.entries(copied)) assert.equal(sha256(read("harbour-notes/public", file)), sha256(read(source)), file);
});

test("title card copy avoids the PT Serif ligature pairs", () => {
  const props = read("title-card/src/Root.tsx").toString().match(/defaultProps: TitleCardProps = \{([\s\S]*?)\n\};/);
  assert.ok(props, "default props not found");
  const strings = [...props[1].matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  assert.equal(strings.length, 7);
  for (const text of strings) assert.doesNotMatch(text, /f[il]/, text);
});

for (const name of readdirSync(join(root, "refusals"))) {
  test(`${name}: expected.json points at the real source lines`, () => {
    const { composition, unsupported } = JSON.parse(read("refusals", name, "expected.json"));
    assert.match(read("refusals", name, "src/Root.tsx").toString(), new RegExp(`id="${composition}"`));
    assert.ok(unsupported.length > 0);
    for (const { file, line, text } of unsupported) {
      const found = read("refusals", name, file).toString().split("\n")[line - 1];
      assert.ok(found?.includes(text), `${file}:${line} is ${found}`);
    }
  });
}
