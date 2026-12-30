import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { CODES } from "../src/diagnostics.ts";
import { FONT_LOCK, type LockedFamily, readFontLock } from "../src/font-lock.ts";

const POPPINS = join(import.meta.dirname, "../../../fixtures/fonts/poppins");

function tempFolder(t: TestContext): string {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "blood-video-test-")));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

/** Puts a file into the project, and gives what the lock file has to say about it. */
function add(root: string, from: string, path: string) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  copyFileSync(join(POPPINS, from), join(root, path));
  const contents = readFileSync(join(root, path));
  return { path, bytes: contents.length, sha256: createHash("sha256").update(contents).digest("hex") };
}

const LATIN = "U+0000-00FF, U+0131, U+20AC";

function project(t: TestContext): { root: string; lock: { version: number; families: LockedFamily[] } } {
  const root = tempFolder(t);
  const font = (weight: number, from: string) => ({
    ...{ style: "normal" as const, weight, subset: "latin", unicode_range: LATIN },
    ...add(root, from, `fonts/poppins/${weight}.ttf`),
    source: null,
  });
  const files = [font(400, "Poppins-Regular.ttf"), font(700, "Poppins-Bold.ttf")];
  const lock = { version: 0, families: [{ family: "Poppins", license: add(root, "OFL.txt", "fonts/poppins/OFL.txt"), files }] };
  save(root, lock);
  return { root, lock };
}

const save = (root: string, lock: unknown) => writeFileSync(join(root, FONT_LOCK), JSON.stringify(lock, null, 2));
const said = (root: string) => {
  const { families, problems } = readFontLock(root);
  if (problems.length > 0) assert.deepEqual(families, [], "nothing may be used if anything is wrong");
  return problems.map(({ code, feature, message }) => `${code} ${feature}: ${message}`);
};

test("reads the families in their order, whatever the spaces and the order of the keys", (t) => {
  const { root, lock } = project(t);
  assert.deepEqual(readFontLock(root), { families: lock.families, problems: [] });
  const turned = { families: lock.families.map(({ family, license, files }) => ({ files, license, family })), version: 0 };
  writeFileSync(join(root, FONT_LOCK), `\n${JSON.stringify(turned)}\n`);
  assert.deepEqual(readFontLock(root), { families: lock.families, problems: [] });
});

test("a project without a lock file has no locked fonts", (t) => {
  assert.deepEqual(readFontLock(tempFolder(t)), { families: [], problems: [] });
});

test("names every file that is missing or has changed", (t) => {
  const { root, lock } = project(t);
  const [regular, bold] = lock.families[0]!.files;
  const path = join(root, regular!.path);
  const contents = readFileSync(path);
  contents[contents.length - 1]! ^= 1;
  writeFileSync(path, contents);
  rmSync(join(root, bold!.path));
  writeFileSync(join(root, lock.families[0]!.license.path), "short");
  const changed = createHash("sha256").update(contents).digest("hex");
  assert.deepEqual(said(root), [
    `BV4010 fonts/poppins/OFL.txt: this file has changed: it has 5 bytes, not ${lock.families[0]!.license.bytes} (listed in ${FONT_LOCK})`,
    `BV4010 fonts/poppins/400.ttf: this file has changed: the SHA-256 is ${changed}, not ${regular!.sha256} (listed in ${FONT_LOCK})`,
    `BV4010 fonts/poppins/700.ttf: this file is missing (listed in ${FONT_LOCK})`,
  ]);
});

test("a folder in the place of a font counts as missing", (t) => {
  const { root, lock } = project(t);
  const path = join(root, lock.families[0]!.files[0]!.path);
  rmSync(path);
  mkdirSync(path);
  assert.deepEqual(said(root), [`BV4010 fonts/poppins/400.ttf: this file is missing (listed in ${FONT_LOCK})`]);
});

test("names every file that the system cannot read, and goes on with the others", (t) => {
  const { root, lock } = project(t);
  const { license, files } = lock.families[0]!;
  const [regular, bold] = files;
  for (const path of [license.path, regular!.path]) {
    rmSync(join(root, path));
    symlinkSync(join(root, path), join(root, path));
  }
  rmSync(join(root, bold!.path));
  assert.deepEqual(said(root), [
    `BV4010 ${license.path}: this file cannot be read (ELOOP) (listed in ${FONT_LOCK})`,
    `BV4010 ${regular!.path}: this file cannot be read (ELOOP) (listed in ${FONT_LOCK})`,
    `BV4010 ${bold!.path}: this file is missing (listed in ${FONT_LOCK})`,
  ]);
});

test("a file without permission to read it is named", { skip: process.getuid?.() === 0 || process.platform === "win32" }, (t) => {
  const { root, lock } = project(t);
  const { path } = lock.families[0]!.files[0]!;
  chmodSync(join(root, path), 0);
  assert.deepEqual(said(root), [`BV4010 ${path}: this file cannot be read (EACCES) (listed in ${FONT_LOCK})`]);
  chmodSync(join(root, FONT_LOCK), 0);
  assert.deepEqual(said(root), [`BV4009 ${FONT_LOCK}: cannot be read (EACCES)`]);
});

test("a lock file that is a link must lead to a file", (t) => {
  const { root } = project(t);
  const path = join(root, FONT_LOCK);
  const contents = readFileSync(path);
  for (const [target, message] of [
    [FONT_LOCK, "cannot be read (ELOOP)"],
    ["gone.json", "is a link to a file that is not there"],
  ] as const) {
    rmSync(path);
    symlinkSync(target, path);
    assert.deepEqual(said(root), [`BV4009 ${FONT_LOCK}: ${message}`]);
  }
  writeFileSync(join(root, "gone.json"), contents);
  assert.deepEqual(said(root), []);
});

test("follows a link inside the project, but not out of it", (t) => {
  const { root, lock } = project(t);
  const { path } = lock.families[0]!.files[0]!;
  rmSync(join(root, path));
  copyFileSync(join(POPPINS, "Poppins-Regular.ttf"), join(root, "same.ttf"));
  symlinkSync(join(root, "same.ttf"), join(root, path));
  assert.deepEqual(said(root), []);
  rmSync(join(root, path));
  symlinkSync(join(realpathSync(POPPINS), "Poppins-Regular.ttf"), join(root, path));
  assert.deepEqual(said(root), [`BV4010 ${path}: this is a link to a file outside the project (listed in ${FONT_LOCK})`]);
});

test("refuses everything that the format does not allow, and says where", (t) => {
  const { root, lock } = project(t);
  type Any = Record<string, any>;
  const cases: [string, (lock: Any, family: Any, file: Any) => void][] = [
    ["version", (l) => (l["version"] = 1)],
    ["version", (l) => (l["version"] = "0")],
    ["extra", (l) => (l["extra"] = 0)],
    ["families", (l) => (l["families"] = {})],
    ["families", (l) => (l["families"] = [])],
    ["families[0]", (l) => (l["families"] = ["Poppins"])],
    ["families[0].license", (_, f) => delete f["license"]],
    ["families[0].license", (_, f) => (f["license"] = null)],
    ["families[0].license.source", (_, f) => (f["license"].source = null)],
    ["families[0].files", (_, f) => (f["files"] = [])],
    ...["", " Poppins", "PT  Serif", "Poppins!", "Poppins\n", 7].map((name): (typeof cases)[number] => ["families[0].family", (_, f) => (f["family"] = name)]),
    ...["oblique", "", null].map((style): (typeof cases)[number] => ["families[0].files[0].style", (_, _f, file) => (file["style"] = style)]),
    ...[0, 1001, 400.5, "400", null].map((weight): (typeof cases)[number] => ["families[0].files[0].weight", (_, _f, file) => (file["weight"] = weight)]),
    ...["", "Latin", "latin ext", "-latin", null].map((subset): (typeof cases)[number] => ["families[0].files[0].subset", (_, _f, file) => (file["subset"] = subset)]),
    ...["", "latin", "U+", "U+4??", "U+20-10", "U+110000", "U+0-FF,", "U+0-FF U+131", "0-FF", null].map((range): (typeof cases)[number] => [
      "families[0].files[0].unicode_range",
      (_, _f, file) => (file["unicode_range"] = range),
    ]),
    ...["", "/a.ttf", "../a.ttf", "a/../b.ttf", "./a.ttf", "a/./b.ttf", "a//b.ttf", "a/", "a/..", "c:a.ttf", "a\\b.ttf", "a\nb.ttf", "a\u0085.ttf", null].map((path): (typeof cases)[number] => [
      "families[0].files[0].path",
      (_, _f, file) => (file["path"] = path),
    ]),
    ...[-1, 0.5, "5", 2 ** 53].map((bytes): (typeof cases)[number] => ["families[0].files[0].bytes", (_, _f, file) => (file["bytes"] = bytes)]),
    ["families[0].files[0].sha256", (_, _f, file) => (file["sha256"] = file["sha256"].toUpperCase())],
    ["families[0].files[0].sha256", (_, _f, file) => (file["sha256"] = file["sha256"].slice(1))],
    ...["http://example.com/a", "https://", "a.ttf", 1].map((source): (typeof cases)[number] => ["families[0].files[0].source", (_, _f, file) => (file["source"] = source)]),
  ];
  for (const [where, change] of cases) {
    const copy: Any = structuredClone(lock);
    change(copy, copy["families"][0], copy["families"][0].files[0]);
    save(root, copy);
    const { problems } = readFontLock(root);
    assert.deepEqual(problems.map(({ code, feature }) => [code, feature]), [[CODES.fontLock, `${FONT_LOCK}: ${where}`]], JSON.stringify(copy));
  }
});

test("a family can say what else there is of it", (t) => {
  const { root, lock } = project(t);
  const family = lock.families[0]!;
  const available = { styles: { normal: [300, 400, 700], italic: [400] }, subsets: ["latin", "latin-ext"] };
  const withAll = (value: unknown) => ({ version: 0, families: [{ ...family, available: value }] });
  save(root, withAll(available));
  assert.deepEqual(readFontLock(root), { families: [{ ...family, available }], problems: [] });
  const at = `BV4009 ${FONT_LOCK}: families[0].`;
  for (const [value, messages] of [
    [null, ["available: must be an object"]],
    [{ styles: available.styles }, ["available.subsets: is missing"]],
    [{ ...available, extra: 0 }, ["available.extra: is not known"]],
    [{ ...available, styles: { normal: [400, 700], oblique: [400] } }, ["available.styles.oblique: is not known"]],
    [{ ...available, styles: { normal: [] } }, ["available.styles.normal: must not be empty"]],
    [{ ...available, styles: { normal: ["400"] } }, ["available.styles.normal[0]: must be a whole number from 1 to 1000"]],
    [{ ...available, subsets: ["Latin"] }, ['available.subsets[0]: must be a name such as "latin-ext"']],
    // The files have to be among what there is.
    [{ ...available, styles: { normal: [400] } }, ['files[1]: has the weight 700 in style normal, which "available" does not name']],
    [{ styles: { normal: [400, 700] }, subsets: ["greek"] }, [0, 1].map((n) => `files[${n}]: has the subset latin, which "available" does not name`)],
  ] as [unknown, string[]][]) {
    save(root, withAll(value));
    assert.deepEqual(said(root), messages.map((one) => at + one), JSON.stringify(value));
  }
});

test("reports every fault of the lock file at once", (t) => {
  const { root, lock } = project(t);
  save(root, { version: 0, families: [{ ...lock.families[0], family: "", files: [{ ...lock.families[0]!.files[0], weight: 0, style: "bold" }] }] });
  assert.equal(said(root).length, 3);
});

test("refuses a lock file that is no JSON, no UTF-8, no file or not an object", (t) => {
  const { root } = project(t);
  for (const [contents, message] of [
    ["<<<<<<< HEAD\n{}", "is not JSON"],
    ["", "is not JSON"],
    // An address may hold a password, so nothing of the file is quoted.
    [`{ "source": "https://SECRET" "SECRET" }`, "is not JSON at position 29"],
    [`{ "a": SECRET }`, "is not JSON"],
    [Buffer.from([0x22, 0xff, 0x22]), "is not UTF-8"],
    ["[]", "must be an object"],
    ["null", "must be an object"],
  ] as const) {
    writeFileSync(join(root, FONT_LOCK), contents);
    const problems = said(root);
    assert.deepEqual(problems, [`BV4009 ${FONT_LOCK}: ${message}`]);
  }
  rmSync(join(root, FONT_LOCK));
  mkdirSync(join(root, FONT_LOCK));
  assert.deepEqual(said(root), [`BV4009 ${FONT_LOCK}: must be a file`]);
});

test("refuses the same family or the same font twice", (t) => {
  const { root, lock } = project(t);
  const family = lock.families[0]!;
  const again = (name: string) => ({ version: 0, families: [family, { ...family, family: name }] });
  save(root, again("Poppins"));
  assert.deepEqual(said(root), [`BV4009 ${FONT_LOCK}: families[1].family: "Poppins" is there twice`]);
  save(root, again("Pop pins"));
  assert.deepEqual(said(root), [`BV4009 ${FONT_LOCK}: families[1].family: "Pop pins" and "Poppins" are too much alike`]);
  const [regular] = family.files;
  save(root, { version: 0, families: [{ ...family, files: [regular, regular] }] });
  assert.deepEqual(said(root), [`BV4009 ${FONT_LOCK}: families[0].files[1]: has the same style, weight, subset and unicode_range as one before it`]);
  save(root, { version: 0, families: [{ ...family, files: [regular, { ...regular, unicode_range: "U+0100-02BA" }] }] });
  assert.deepEqual(said(root), []);
  // Ranges count as they are written.
  save(root, { version: 0, families: [{ ...family, files: [{ ...regular, unicode_range: "U+41" }, { ...regular, unicode_range: "U+0041" }] }] });
  assert.deepEqual(said(root), []);
});
