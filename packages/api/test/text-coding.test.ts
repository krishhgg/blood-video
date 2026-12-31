// TextEncoder and TextDecoder. What Chrome answers is in fixtures/window/questions.ts, and recorded there.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { CLONES, CODING } from "./fixtures/window/questions.ts";

const folder = mkdtempSync(join(tmpdir(), "blood-video-coding-"));
const script = await (async () => {
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.jsx"), 'import { registerRoot } from "remotion"; registerRoot(() => null);');
    return await bundled(join(folder, "index.jsx"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
})();
const quickjs = await quickJsRealm();
await load(quickjs, script);
const bare = bareRealm();
await load(bare, script);
const realms = { quickjs, bare };
const ask = (realm: { run(code: string): string }, code: string): unknown => JSON.parse(realm.run(`JSON.stringify((0, eval)(${JSON.stringify(`"use strict"; ${code}`)}))`));

test("texts and bytes are those of Chrome", () => {
  for (const [name, realm] of Object.entries(realms)) for (const [code, answer] of CODING) assert.deepEqual(ask(realm, code), answer, `${name}: ${code}`);
});

test("copies are those of Chrome", () => {
  // These two engines have no DOMException, which the renderer's has.
  for (const [name, realm] of Object.entries(realms)) for (const [code, answer] of CLONES) if (!code.includes("DOMException")) assert.deepEqual(ask(realm, code), answer, `${name}: ${code}`);
});

test("random bytes and texts are read and written as in Node", () => {
  let seed = 1;
  const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  // Most of them near a border: of a length, of the pairs, and of the last character.
  const BYTES = [0x00, 0x61, 0x7f, 0x80, 0x82, 0x8f, 0x90, 0x9f, 0xa0, 0xac, 0xbb, 0xbf, 0xc0, 0xc1, 0xc2, 0xdf, 0xe0, 0xe2, 0xed, 0xef, 0xf0, 0xf4, 0xf5, 0xff];
  const cases = Array.from({ length: 3000 }, () => {
    const parts = Array.from({ length: 1 + pick(3) }, () => Array.from({ length: pick(9) }, () => (pick(6) ? BYTES[pick(BYTES.length)]! : pick(256))));
    return { parts, fatal: pick(4) === 0, ignoreBOM: pick(3) === 0 };
  });
  const texts = Array.from({ length: 1000 }, () => Array.from({ length: pick(6) }, () => [0x61, 0x7f, 0x80, 0x7ff, 0x800, 0xd7ff, 0xd800, 0xdbff, 0xdc00, 0xdfff, 0xe000, 0xfeff, 0xffff][pick(13)]!));
  // Runs here and in the other engines.
  const code = `((cases, texts) => [cases.map(({ parts, fatal, ignoreBOM }) => {
    const decoder = new TextDecoder("utf-8", { fatal, ignoreBOM });
    const units = (text) => Array.from({ length: text.length }, (_, i) => text.charCodeAt(i));
    // After an error the browsers do not agree with the standard, see questions.ts. So this stops there.
    try { return parts.map((bytes, i) => units(decoder.decode(new Uint8Array(bytes), { stream: i < parts.length - 1 }))); } catch (error) { return error.name; }
  }), texts.map((units) => {
    const text = String.fromCharCode(...units), room = new Uint8Array(7), { read, written } = new TextEncoder().encodeInto(text, room);
    return [Array.from(new TextEncoder().encode(text)), read, written, Array.from(room)];
  })])(${JSON.stringify(cases)}, ${JSON.stringify(texts)})`;
  const wanted = JSON.parse(JSON.stringify((0, eval)(code))) as unknown[][];
  assert.equal(wanted[0]!.filter((one) => one === "TypeError").length > 300, true);
  for (const realm of Object.values(realms)) assert.deepEqual(ask(realm, code), wanted);
});

test("an encoding that we do not have is an error with its name", () => {
  for (const realm of Object.values(realms)) {
    for (const label of ["utf-16le", "SHIFT_JIS", "nonsense"]) assert.throws(() => ask(realm, `new TextDecoder(${JSON.stringify(label)})`), (error: Error) => error.message.includes(`new TextDecoder("${label.toLowerCase()}")`));
  }
});

test("a megabyte takes little time", () => {
  assert.deepEqual(ask(quickjs, `((text) => { const bytes = new TextEncoder().encode(text); return [bytes.length, new TextDecoder().decode(bytes) === text]; })("a\\u00e9\\u20ac\\u{1f600}".repeat(1e5))`), [1e6, true]);
  quickjs.dispose();
});
