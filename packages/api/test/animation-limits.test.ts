// What is shown of a value that CSS does not allow. The recording says how it was made.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { isBelow0, isUnknown } from "../src/animation-values.ts";
import { bareRealm, bundled, load } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode } from "./engine-host.ts";
import { matrixOf } from "./matrix.ts";

interface Recorded {
  halfway: [property: string, from: string, to: string, easing: string, shown: string][];
  curves: Record<string, [number, number]>;
  texts: Record<string, Record<string, boolean>>;
  belowZero: Record<string, "kept" | "taken">;
  scenes: Record<string, { property: string; frames: (string | null)[] }>;
}
const recorded = JSON.parse(readFileSync(join(import.meta.dirname, "observed-animation-limits.json"), "utf8")) as Recorded;
const VIDEO = `globalThis.bloodVideo = { time: "video", styles: "" };\n`;
const hyphened = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

async function bundleOf(source: string): Promise<string> {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.tsx"), source);
    return VIDEO + (await bundled(join(folder, "index.tsx")));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
async function* framesOf(script: string, composition: string, count: number): AsyncGenerator<[frame: number, tree: ReplayedNode[]]> {
  const host = await load(bareRealm(), script);
  const replayer = new Replayer();
  for (let frame = 0; frame < count; frame++) {
    const answer = await ask(host, { kind: "frame", composition, props: "{}", frame });
    assert.deepEqual(answer.diagnostics.filter(({ severity }) => severity === "error"), [], `${composition}, frame ${frame}`);
    assert.ok(answer.status === "frame");
    yield [frame, replayer.apply(answer.bytes).tree()];
  }
}
const styleOf = (node: ReplayedNode) => new Map("style" in node ? (node.style as [string, string][]) : []);

const numbersOf = (text: string) => (text.match(/-?[\d.]+(e-?\d+)?/g) ?? []).map(Number);
test("a spring that goes past its end stays at what CSS allows, as in Chrome", async () => {
  const script = VIDEO + (await bundled(join(import.meta.dirname, "fixtures/animation-limits/src/index.tsx")));
  const wrong: string[] = [];
  for (const [scene, { property, frames }] of Object.entries(recorded.scenes)) {
    for await (const [frame, [node]] of framesOf(script, scene, frames.length)) {
      const theirs = frames[frame]!;
      if (theirs === null) {
        assert.equal(node, undefined, `${scene}, frame ${frame}`);
        continue;
      }
      const style = styleOf(node!);
      const ours = style.get(hyphened(property)) ?? "none";
      const isMove = property === "transform";
      const [a, b] = isMove ? [matrixOf(ours), matrixOf(theirs)] : [ours, theirs].map(numbersOf) as [number[], number[]];
      // Chrome leaves out what is 0 in some values, such as "round 0px".
      const far = Math.max(...Array.from({ length: Math.max(a.length, b.length) }, (_, i) => Math.abs((a[i] ?? 0) - (b[i] ?? 0))));
      if (!(far <= 0.02)) wrong.push(`${scene}, frame ${frame}: ${ours} and not ${theirs}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test("each number of a value has its own limit, and an easing goes on past both ends", async () => {
  const curves = Object.keys(recorded.curves);
  const script = await bundleOf(`import { useLayoutEffect, useRef } from "react"; import { Composition, registerRoot } from "remotion";
const halfway: string[][] = ${JSON.stringify(recorded.halfway)}; const curves: string[] = ${JSON.stringify(curves)};
function One({ run }: { run: (e: HTMLElement) => void }) { const ref = useRef<HTMLParagraphElement>(null); useLayoutEffect(() => run(ref.current!), []); return <p ref={ref} />; }
const Halfway = () => <>{halfway.map(([name, from, to, easing], i) => <One key={i} run={(e) => e.animate({ [name!]: [from!, to!] }, { duration: 200, easing, fill: "both" })} />)}</>;
const Curves = () => <>{curves.flatMap((easing) => [-0.3, 1.3].map((at) => <One key={easing + at} run={(e) => e.animate({ transform: ["translateX(0px)", "translateX(100px)"], easing }, { duration: 200, easing: \`linear(\${at}, \${at})\` })} />))}</>;
registerRoot(() => <>{Object.entries({ Halfway, Curves }).map(([id, component]) => <Composition key={id} id={id} component={component} width={6} height={4} fps={30} durationInFrames={9} />)}</>);`);
  for await (const [frame, tree] of framesOf(script, "Halfway", 4)) {
    if (frame !== 3) continue;
    for (const [i, [property, from, to, , shown]] of recorded.halfway.entries()) {
      const ours = styleOf(tree[i]!).get(hyphened(property))!;
      const theirs = shown.replace("rgb(0, 0, 0)", "");
      const [a, b] = property === "transform" ? [matrixOf(ours), matrixOf(theirs)] : [numbersOf(ours), numbersOf(theirs)];
      if (property === "filter" && ours.includes("%")) for (const k of a.keys()) a[k]! /= 100;
      assert.ok(b.every((value, k) => Math.abs(value - a[k]!) < 1e-4) && a.slice(b.length).every((value) => value === 0 || property === "clipPath"), `${from} to ${to}: ${ours} and not ${shown}`);
    }
  }
  for await (const [, tree] of framesOf(script, "Curves", 1)) {
    assert.equal(tree.length, curves.length * 2);
    for (const [i, node] of tree.entries()) {
      const [curve, theirs] = [curves[i >> 1]!, recorded.curves[curves[i >> 1]!]![i % 2]!];
      assert.ok(Math.abs(matrixOf(styleOf(node).get("transform")!)[4]! - theirs) < 0.001, `${curve}: ${styleOf(node).get("transform")} and not ${theirs}`);
    }
  }
});

test("a value that CSS does not know is left out, and one that nobody can judge here is not", () => {
  for (const [name, texts] of Object.entries(recorded.texts)) for (const [text, counts] of Object.entries(texts)) {
    // Chrome does not know foo() either. Nobody can say that here, because CSS gets new functions, so it is no longer judged.
    assert.equal(isUnknown(name, text), !counts && !text.startsWith("foo("), `${name}: ${text}`);
  }
  // Chrome takes all of these, but for the ones with a variable that is not there.
  const unsure = {
    transform: ["translateX(calc(1px + 2%))", "translateX(abs(-10px))", "rotate(atan2(1, 2))", "scale(--own(1))", "translateX(1px", "var(--a)", "inherit", "revert-rule"],
    filter: ["url(#a)", "blur(var(--a))", "drop-shadow(1px 2px color-mix(in srgb, rgb(0 0 0) 10%, blue))", "drop-shadow(1px 2px#fff)", "blur(1px"],
    "clip-path": ["polygon(0 0, 1px 1px)", "path('M0 0')", "circle(5px) border-box", "circle(5%at 10px 20px)", "circle(5px"],
    opacity: ["calc(1 / 2)", "sibling-index()", "var(--a)"],
  };
  for (const [name, texts] of Object.entries(unsure)) for (const text of texts) assert.equal(isUnknown(name, text), false, `${name}: ${text}`);
});

test("a style keeps what it had if a size below 0 comes", () => {
  for (const [name, what] of Object.entries(recorded.belowZero)) assert.equal(isBelow0(name, /^(opacity|z-index|order|flex-grow|flex-shrink|line-height)$/.test(name) ? "-3" : "-3px"), what === "kept", name);
  for (const [name, text] of [["width", "-1%"], ["padding", "4px -1px"], ["filter", "blur(-1px)"]] as const) assert.equal(isBelow0(name, text), true, `${name}: ${text}`);
  for (const [name, text] of [["width", "calc(5px - 9px)"], ["width", "4px"], ["filter", "hue-rotate(-9deg)"], ["clip-path", "inset(-4px)"], ["transform", "scale(-1)"], ["width", "-webkit-fill-available"]] as const) assert.equal(isBelow0(name, text), false, `${name}: ${text}`);
});

test("a scale that runs is told once for each element, in every later frame, and only if it may be seen", async () => {
  // The scenes are in scales.tsx.
  const cases: Record<string, boolean> = { letters: true, background: true, border: true, picture: true, motion: true, empty: false, emptyWithSheet: true, move: false, same: false, noTime: false, style: false };
  const bundle = VIDEO + (await bundled(join(import.meta.dirname, "fixtures/animation-limits/src/scales.tsx")));
  for (const [name, told] of Object.entries(cases)) {
    for (const asked of [[0, 1, 2, 9], [9]]) {
      const host = await load(bareRealm(), bundle.replace(`styles: ""`, `styles: ${name === "emptyWithSheet" ? `"p { color: red }"` : `""`}`));
      for (const frame of asked) {
        const { diagnostics } = await ask(host, { kind: "frame", composition: name, props: "{}", frame });
        const found = diagnostics.filter(({ code }) => code === "BV5013");
        assert.deepEqual(found.map(({ severity, feature }) => `${severity} ${feature}`), told ? ["warning scale in animate()"] : [], `${name}, frame ${frame} of ${asked}`);
      }
    }
  }
});

test("a function that is not calculated here stops with its name, and is never left out or mixed", async () => {
  const pairs = [["transform", "translateX(abs(-10px))", "translateX(abs(50px))"], ["opacity", "sign(-1)", "sign(1)"], ["filter", "blur(1px", "blur(5px"], ["clipPath", "circle(5%at 1px 2px)", "circle(9%at 1px 2px)"]];
  const script = await bundleOf(`import { useLayoutEffect, useRef } from "react"; import { Composition, registerRoot } from "remotion";
const pairs: string[][] = ${JSON.stringify(pairs)};
registerRoot(() => <>{pairs.map(([name, from, to], i) => <Composition key={i} id={"P" + i} component={() => { const ref = useRef<HTMLParagraphElement>(null); useLayoutEffect(() => void ref.current!.animate({ [name!]: [from!, to!] }, 200), []); return <p ref={ref} />; }} width={6} height={4} fps={30} durationInFrames={9} />)}</>);`);
  for (const [i, [name, from]] of pairs.entries()) {
    const { diagnostics } = await ask(await load(bareRealm(), script), { kind: "frame", composition: `P${i}`, props: "{}", frame: 2 });
    const [found] = diagnostics.filter(({ severity }) => severity === "error");
    assert.ok(found?.code === "BV3007" && found.feature.startsWith(`${hyphened(name!)} from ${from}`), JSON.stringify(diagnostics));
  }
});
