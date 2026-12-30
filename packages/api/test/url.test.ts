// URL and URLSearchParams, if the time follows the video. What Chrome answers is in observed-url.json, see fixtures/url/record.mjs.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { answerTo, CASES, PROGRAMS } from "./fixtures/url/cases.mjs";

const observed = JSON.parse(readFileSync(new URL("observed-url.json", import.meta.url), "utf8")) as { browser: string; answers: string[] };
const folder = mkdtempSync(join(tmpdir(), "blood-video-url-"));
const script = await (async () => {
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.jsx"), 'import { registerRoot } from "remotion"; registerRoot(() => null);');
    return await bundled(join(folder, "index.jsx"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
})();
const realms = { quickjs: await quickJsRealm(), bare: bareRealm() };
for (const realm of Object.values(realms)) await load(realm, `globalThis.bloodVideo = { time: "video" };\n${script}`);
const ask = (realm: { run(code: string): string }, code: string): unknown => JSON.parse(realm.run(`JSON.stringify((0, eval)(${JSON.stringify(code)}))`));
/** The message of what is refused, after the answers of those that are not. */
const REFUSALS = `(run) => { try { return run(); } catch (error) { if (error.name !== "Refusal") throw error; return { refused: error.message }; } }`;

test("addresses are read as in Chrome, or refused with their name", () => {
  assert.match(observed.browser, /^Google Chrome for Testing 161\.0\.8219\.4 /);
  assert.equal(observed.answers.length, CASES.length);
  for (const [name, realm] of Object.entries(realms)) {
    const answers = ask(realm, `"use strict"; (() => { const answerTo = ${answerTo}, may = ${REFUSALS}; return ${JSON.stringify(CASES)}.map((one) => may(() => answerTo(one, URL))); })()`) as (string | { refused: string })[];
    let refused = 0;
    answers.forEach((answer, at) => {
      if (typeof answer === "string") return assert.equal(answer, observed.answers[at], `${name}: ${JSON.stringify(CASES[at])}`);
      refused++;
      assert.match(answer.refused, /URL (of|with the host) "/, name);
    });
    // Fewer would be fine, but more is something lost.
    assert.equal(refused, 20, name);
  }
});

test("lists of names and values are those of Chrome", () => {
  for (const [name, realm] of Object.entries(realms)) for (const [code, expected] of PROGRAMS) assert.deepEqual(ask(realm, code), expected, `${name}: ${code}`);
});

test("what is not certain is an error with its name, never another address", () => {
  const cases: [code: string, message: RegExp][] = [
    ["new URL('http://b\\u00fccher.example/')", /URL with the host "bücher\.example"/],
    ["URL.canParse('http://b\\u00fccher.example/')", /URL with the host "bücher\.example"/],
    ["new URL('file:////a')", /URL of "file:\/\/\/\/a"/],
    ["new URL('\\\\a', 'foo:/a/b')", /URL of "\\\\a"/],
    ["new URL('http://[::1.2.3.04]/')", /URL of "\[::1\.2\.3\.04\]"/],
    ["(new URL('file://h/x').host = 'localhost')", /URL of "localhost"/],
    ["URL.createObjectURL({})", /URL\.createObjectURL\(\)/],
    ["URL.revokeObjectURL('blob:x')", /URL\.revokeObjectURL\(\)/],
  ];
  for (const [name, realm] of Object.entries(realms)) for (const [code, message] of cases) assert.match((ask(realm, `(${REFUSALS})(() => ${code})`) as { refused: string }).refused, message, `${name}: ${code}`);
});

test("without a time that follows the video there is still no URL", async () => {
  const realm = bareRealm();
  await load(realm, script);
  assert.deepEqual(ask(realm, "[typeof URL, typeof URLSearchParams]"), ["undefined", "undefined"]);
});
