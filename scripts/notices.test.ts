import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { isText, NAME, noticeProblems } from "./notices.ts";

const root = resolve(import.meta.dirname, "..");
// The files of these tests name licences without being under them.
const files = new Map(
  execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter((file) => file !== "" && !file.startsWith("scripts/notices.") && existsSync(join(root, file)))
    .map((file) => [file, isText(file) ? readFileSync(join(root, file), "utf8") : ""]),
);

test("every third-party part has a notice next to it", () => {
  assert.ok(files.size > 500);
  assert.deepEqual(noticeProblems(files), []);
});

test("a package that loses its notice is reported", () => {
  const notices = [...files.keys()].filter((file) => file.endsWith(`/${NAME}`));
  assert.ok(notices.length > 5);
  for (const notice of notices) {
    const without = new Map(files);
    without.delete(notice);
    assert.ok(noticeProblems(without).includes(`${NAME}: ${notice} does not exist.`), notice);
    // The copied script in scripts/ has no copyright line of its own, so only the list shows that its notice is gone.
    if (notice === `scripts/${NAME}`) continue;
    // Now without the line in the list, so that only the parts themselves can be the reason.
    without.set(NAME, files.get(NAME)!.split("\n").filter((line) => !line.includes(`(${notice})`)).join("\n"));
    const folder = notice.slice(0, -NAME.length);
    const about = noticeProblems(without).filter((problem) => problem.includes(folder) && !problem.endsWith("does not exist."));
    assert.notDeepEqual(about, [], notice);
  }
});

test("new third-party parts need a notice that names them", () => {
  const added: [string, string, RegExp][] = [
    ["pkg/yuv/vendor/lib/a.c", "", /pkg\/THIRD-PARTY-NOTICES.md: does not name pkg\/yuv\/vendor/],
    ["pkg/font/testdata/other.ttf", "", /does not name pkg\/font\/testdata\/other.ttf/],
    ["pkg/yuv/src/table.blood", "// Copyright (c) 2020 Somebody", /does not name pkg\/yuv\/src\/table.blood/],
    ["pkg/yuv/package.blood", 'Dep { name: "other", source: .Blood }', /does not name other/],
    ["pkg/yuv/testdata/capture.mjs", 'import "../../../tools/reference/lib/browser.mjs"', /does not name Chrome Headless Shell/],
    ["pkg/yuv/testdata/draw.mjs", "const { chromium } = createRequire(process.cwd() + '/')('playwright');", /does not name Chrome Headless Shell/],
    ["pkg/yuv/testdata/draw.mjs", 'import { chromium } from "playwright-core";', /does not name Chrome Headless Shell/],
    ["pkg/yuv/make.py", "import scipy.signal", /does not name scipy/],
    ["packages/api/package.json", '{ "dependencies": { "left-pad": "1.0.0" } }', /does not name left-pad/],
    ["tools/check-video/package.json", '{ "dependencies": { "react": "1.0.0" } }', /no THIRD-PARTY-NOTICES.md next to it/],
  ];
  for (const [file, text, expected] of added) {
    const problems = noticeProblems(new Map([...files, [file, text]]));
    assert.equal(problems.length, 1, `${file}: ${problems.join("\n")}`);
    assert.match(problems[0]!, expected);
  }
});

test("a Python script next to another one is no third-party part, but what it brings in is", () => {
  const withFiles = (...added: [string, string][]) => noticeProblems(new Map([...files, ...added]));
  assert.deepEqual(withFiles(["pkg/yuv/make.py", "from shapes import box"], ["pkg/yuv/shapes.py", "import math"]), []);
  assert.deepEqual(withFiles(["pkg/yuv/make.py", "from shapes import box"], ["pkg/yuv/shapes.py", "import scipy"]), [`pkg/${NAME}: does not name scipy, which pkg/yuv/shapes.py uses.`]);
  // One in another folder is not what Python takes.
  assert.deepEqual(withFiles(["pkg/yuv/make.py", "from shapes import box"], ["pkg/font/shapes.py", ""]), [`pkg/${NAME}: does not name shapes, which pkg/yuv/make.py uses.`]);
});

test("the list at the top must be complete and hold no licence text", () => {
  const index = files.get(NAME)!;
  const change = (text: string) => noticeProblems(new Map([...files, [NAME, text]]));
  assert.deepEqual(change(index.replace(/^- \[pkg\/js.*\n/m, "")), [`${NAME}: pkg/js/${NAME} is missing from the list.`]);
  assert.deepEqual(change(`${index}\n- [x](pkg/gone/${NAME})\n`), [`${NAME}: pkg/gone/${NAME} does not exist.`]);
  assert.equal(change(`${index}\n\`\`\`text\n`).length, 1);
});
