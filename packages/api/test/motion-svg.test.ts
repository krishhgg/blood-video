// Attributes and styles of SVG elements that `motion` moves by itself, against Chrome. The recording says how it was made.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode } from "./engine-host.ts";

type Scene = { element: number; tag: string; still: Record<string, string>; moving: Record<string, string[]> };
const { scenes } = JSON.parse(readFileSync(join(import.meta.dirname, "observed-motion-svg.json"), "utf8")) as { scenes: Record<string, Scene> };

type Shown = { tag: string; parts: Map<string, string> };
const elements = (node: ReplayedNode): Shown[] => {
  if (!("tag" in node)) return [];
  const [attributes, style] = [node.attributes as [string, string][], node.style as [string, string][]];
  return [{ tag: node.tag!, parts: new Map([...attributes, ...style.map(([name, value]) => [`style.${name}`, value] as const)]) }, ...(node.children ?? []).flatMap(elements)];
};

const NUMBERS = /-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g;
/** Chrome gives colors in a style back as rgb(). */
const plain = (value: string) => value.replace(/^rgba\((.*), 1\)$/, "rgb($1)").replace(/^#(..)(..)(..)$/, (_, ...parts: string[]) => `rgb(${parts.slice(0, 3).map((part) => Number.parseInt(part, 16)).join(", ")})`);
/** A style comes back from Chrome with six digits. So no number may be further away than half of the last one, and an attribute not at all. */
function isAs(name: string, ours: string | undefined, theirs: string): boolean {
  if (ours === undefined || !name.startsWith("style.")) return ours === theirs;
  const [a, b] = [plain(ours), plain(theirs)];
  if (a.replace(NUMBERS, "#") !== b.replace(NUMBERS, "#")) return false;
  const numbers = b.match(NUMBERS) ?? [];
  // Of an animation, which Chrome draws some microseconds after the time of the frame. As much as in motion-moves.test.ts.
  if (name === "style.opacity") return Math.abs(Number(a) - Number(b)) <= 0.0001;
  return (a.match(NUMBERS) ?? []).every((text, i) => Math.abs(Number(text) - Number(numbers[i])) <= Math.max(1e-6, Math.abs(Number(numbers[i])) * 5.01e-6));
}

const script = `globalThis.bloodVideo = { time: "video", styles: "" };\n${await bundled(join(import.meta.dirname, "fixtures/motion-svg/src/index.tsx"))}`;
test("the recording has every scene", async () => {
  const listed = await ask(await load(bareRealm(), script), { kind: "list" });
  assert.ok(listed.status === "compositions");
  assert.deepEqual(listed.compositions.map(({ id }) => id), Object.keys(scenes));
});
for (const [scene, { element, tag, still, moving }] of Object.entries(scenes)) {
  test(`motion moves SVG as in Chrome: ${scene}`, async () => {
    const host = await load(bareRealm(), script);
    const replayer = new Replayer();
    for (let frame = 0; frame < 24; frame++) {
      const answer = await ask(host, { kind: "frame", composition: scene, props: "{}", frame });
      assert.deepEqual([answer.status, answer.diagnostics.filter(({ severity }) => severity === "error")], ["frame", []], `frame ${frame}`);
      assert.ok(answer.status === "frame");
      const ours = replayer.apply(answer.bytes).tree().flatMap(elements)[element]!;
      assert.equal(ours.tag, tag);
      assert.deepEqual([...ours.parts.keys()].sort(), [...Object.keys(still), ...Object.keys(moving)].sort(), `frame ${frame}`);
      const wanted = [...Object.entries(still), ...Object.entries(moving).map(([name, values]) => [name, values[frame]!] as const)];
      assert.deepEqual(wanted.filter(([name, value]) => !isAs(name, ours.parts.get(name), value)).map(([name, value]) => [name, ours.parts.get(name), value]), [], `frame ${frame}`);
    }
  });
}
