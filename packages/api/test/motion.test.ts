// The npm packages motion and framer-motion, in the versions of package.json. fixtures/motion has one composition for each way of writing.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, frame, Replayer } from "./engine-host.ts";
import { READ_ANEW, STYLES_READ_ANEW } from "../src/motion.ts";

const script = await bundled(join(import.meta.dirname, "fixtures/motion/src/index.tsx"));
const quickjs = await quickJsRealm();
test.after(() => quickjs.dispose());
const host = await load(quickjs, script);
const listed = await ask(host, { kind: "list" });
assert.equal(listed.status, "compositions");
const names = new Map(listed.compositions.map(({ id, defaultProps }) => [(defaultProps as { name: string }).name, id]));
const replayer = new Replayer();

/** The style of the innermost element, and what is reported about motion components. */
async function drawn(name: string, at: number, from = { host, replayer }) {
  const result = await frame(from.host, names.get(name)!, at, { name });
  let [element] = from.replayer.apply(result.bytes).tree().slice(-1);
  while (element?.children?.[0]?.tag !== undefined) element = element.children[0];
  const style = Object.fromEntries((element?.style ?? []) as [string, string][]);
  const others = result.diagnostics.filter(({ code }) => code !== "BV3016");
  // From motionValue() at the top of the fixture's module.
  assert.deepEqual(others.map(({ severity, code, message }) => [severity, code, message.startsWith("while the project loads")]), [["warning", "BV3008", true]], name);
  return { style, found: result.diagnostics.filter(({ code }) => code === "BV3016") };
}

test("the packages still have the mark by which their components are found", () => {
  // If this fails after an update, nothing below is reported any more. Find out how to know such a component now.
  assert.equal(quickjs.run("marks.join()"), "true,true,true,true");
});

test("the engine's Symbol.for looks as before, and the mark is known however its name is written", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, "package.json"), "{}");
  writeFileSync(join(folder, "index.jsx"), `import { Composition, registerRoot } from "remotion";
    const mark = Symbol.for({ toString: () => "motionComponentSymbol" });
    const Marked = Object.assign(() => <p />, { [mark]: true });
    registerRoot(() => <Composition id="Marked" component={() => <Marked animate={{ x: 1 }} />} width={6} height={4} fps={30} durationInFrames={9} />);`);
  const code = await bundled(join(folder, "index.jsx"));
  const other = await quickJsRealm();
  try {
    for (const realm of [bareRealm(), other]) {
      const look = () => realm.run('JSON.stringify([Symbol.for.name, Symbol.for.length, "prototype" in Symbol.for, Object.getOwnPropertyDescriptor(Symbol, "for"), Symbol.for("a") === Symbol.for("a"), Symbol.keyFor(Symbol.for("a"))])');
      const before = look();
      const { diagnostics } = await frame(await load(realm, code), "Marked", 0);
      assert.deepEqual(diagnostics.map(({ severity, code, feature }) => [severity, code, feature]), [["error", "BV3016", "animate on a motion component"]]);
      assert.equal(look(), before);
    }
  } finally {
    other.dispose();
  }
});

test("values from the frame are right in every order of the frames, without a report", async () => {
  for (const name of ["initial=false", "initial=false in framer-motion", "initial=false in createElement", "initial=false in motion.create", "initial=false and variants", "style", "style in LazyMotion", "initial alone", "whileHover and whileTap", "exit without AnimatePresence", "exit in another context", "exit below a context with getters", "exit below a closed context", "exit beside AnimatePresence", "a component that comes later", "a child like its parent", "a child with initial=false", "a child without that variant", "a child with inherit=false", "a child with animate=false", "a child with a variant named like a method", "a component that draws nothing at first", "a component that draws only text at first"]) {
    for (const at of [15, 30, 3, 15, 16, 30]) {
      const { style, found } = await drawn(name, at);
      const isThere = !name.startsWith("a component that") || at >= 15;
      assert.deepEqual([style, found], [isThere ? { opacity: String(at / 30), transform: `translateX(${at}px)` } : {}, []], `${name} at ${at}`);
    }
  }
});

test("what moves by real time is an error at its place, however it is written", async () => {
  const wrong = { animate: ["initial and animate", "in framer-motion", "in createElement", "in motion.create", "in LazyMotion", "in MotionConfig", "duration 0", "animate alone", "initial=true", "variants on a child", "controls", "controls with initial=false", "first in AnimatePresence"], whileInView: ["whileInView"], exit: ["exit", "exit in framer-motion", "exit in both", "exit in both, with getters", "exit deep inside", "exit when the key changes"] };
  for (const [prop, uses] of Object.entries(wrong)) {
    for (const name of uses) {
      for (const at of [0, 20]) {
        const { found } = await drawn(name, at);
        assert.deepEqual(found.map(({ severity, feature }) => [severity, feature]), [["error", `${prop} on a motion component`]], `${name} at ${at}`);
        assert.equal(found[0]!.source?.file ?? null, name === "in createElement" ? null : "src/index.tsx", name);
      }
    }
  }
  assert.match((await drawn("first in AnimatePresence", 0)).found[0]!.fix, /<AnimatePresence> is not enough/);
});

test("the report shows the line to write instead, with the numbers of the project if it has two", async () => {
  const cases = { "initial and animate": "style={{ opacity: interpolate(frame, [0, 30], [0, 1]) }}", "from -20 to 5": "style={{ x: interpolate(frame, [0, 30], [-20, 5]) }}", "from 0 to 0 and 3 to 7": "style={{ y: interpolate(frame, [0, 30], [3, 7]) }}", "from a text": "style={{ opacity: interpolate(frame, [0, 30], [0, 1]) }}", "variants on a child": "style={{ opacity: interpolate(frame, [0, 30], [0, 1]) }}" };
  for (const [name, line] of Object.entries(cases)) assert.ok((await drawn(name, 0)).found[0]!.fix.includes(line), name);
});

test("a child that starts on its own and then follows its parent is an error", async () => {
  for (const name of ["a child with its own initial", "a child with initial=true", "a child with a named initial", "a child with a named gesture"]) {
    const { found } = await drawn(name, 3);
    assert.deepEqual(found.map(({ severity, feature, source }) => [severity, feature, source?.file]), [["error", "animate of a parent on a motion component", "src/index.tsx"]], name);
  }
});

test("every prop and style that counts as read anew is, in HTML and in SVG", async () => {
  const props = [...READ_ANEW, "data-a", "aria-label"];
  const styles = [...STYLES_READ_ANEW, "--own"];
  for (const name of ["late, and read anew", "late, and read anew in svg", "late, and read anew in path"]) {
    const result = await frame(host, names.get(name)!, 0, { name, props, styles });
    const [element] = replayer.apply(result.bytes).tree();
    assert.deepEqual(result.diagnostics.filter(({ code }) => code === "BV3016"), [], name);
    assert.deepEqual(element!.children, [{ text: "text 2" }], name);
    assert.equal(element!.className, "className 2", name);
    assert.deepEqual(element!.attributes!.map(([, value]) => value).sort(), props.filter((prop) => prop !== "className").map((prop) => `${prop} 2`).sort(), name);
    assert.deepEqual(element!.style!.map(([, value]) => value).sort(), styles.map((style) => `${style} 2`).sort(), name);
  }
});

test("a new handler is no error, and no handler is ever called", async () => {
  // Those of motion are from its list of props. The others are examples from the page.
  const on = "Click Focus Blur Load Scroll PointerDown MouseEnter AnimationEnd TransitionEnd Update AnimationStart AnimationComplete BeforeLayoutMeasure LayoutMeasure LayoutAnimationStart LayoutAnimationComplete ViewportEnter ViewportLeave HoverStart HoverEnd Tap TapStart TapCancel Pan PanStart PanSessionStart PanEnd Drag DragStart DragEnd DirectionLock DragTransitionEnd MeasureDragConstraints".split(" ").map((name) => `on${name}`);
  for (const at of [0, 20]) {
    const result = await frame(host, names.get("late handlers")!, at, { name: "late handlers", on });
    assert.deepEqual(result.diagnostics.filter(({ code }) => code === "BV3016"), []);
    replayer.apply(result.bytes);
  }
  assert.equal(quickjs.run("called.join()"), "");
});

test("any other change while the frame waits is an error", async () => {
  const wrong = { initial: ["late initial", "late initial=false"], variants: ["late variants", "late variants on a child", "late loop"], custom: ["late custom"], transformTemplate: ["late transformTemplate"], translateX: ["late translateX"], pathRotation: ["late pathRotation"], opacity: ["late opacity with layout", "late opacity of useMotionValue"], ref: ["late ref"], d: ["late d of useMotionValue"], onClick: ["late onClick that is text"], borderRadius: ["late borderRadius with layoutId"], "new-prop": ["late unknown"], newStyle: ["late unknown style"] };
  for (const [prop, uses] of Object.entries(wrong)) for (const name of uses) {
    const { found } = await drawn(name, 4);
    assert.deepEqual(found.filter(({ severity }) => severity === "error").map(({ feature, fix }) => [feature, /Define functions outside/.test(fix)]), [[`${prop} on a motion component`, true]], name);
  }
  // A component that draws no element at first has read its props all the same. It has a prop of its own, too, which we do not know.
  for (const name of ["late x after nothing", "late x after text", "late x after nothing twice"]) {
    const { found } = await drawn(name, 4);
    assert.deepEqual(found.map(({ severity, feature }) => [severity, feature]), ["shown", "x"].map((prop) => ["error", `${prop} on a motion component`]), name);
  }
});

test("a value that changes while the frame waits is right or an error", async () => {
  for (const [name, style] of [["late opacity", { opacity: "0.5" }], ["late, but shown only then", { opacity: "0.5" }], ["late, with equal values", { transform: "translateX(5px)", opacity: "0.5" }], ["late, without a prototype", { opacity: "0.5" }], ["animate in isStatic", { opacity: "0.3" }], ["rendered again without a wait", { opacity: "0.5", "flex-direction": "row" }], ["late in isStatic", { transform: "translateX(20px)" }]] as const) {
    assert.deepEqual(await drawn(name, 4), { style, found: [] }, name);
  }
  for (const prop of ["animate", "x", "originX"]) {
    const { found } = await drawn(`late ${prop}`, 4);
    assert.deepEqual(found.map(({ severity, feature, message }) => [severity, feature, message.includes("first value")]), [["error", `${prop} on a motion component`, true]]);
  }
});

test("layout and layoutId are warnings", async () => {
  for (const name of ["layout", "layoutId"]) {
    assert.deepEqual((await drawn(name, 7)).found.map(({ severity, feature }) => [severity, feature]), [["warning", `${name} on a motion component`]]);
  }
});

test("V8 gives the same", async () => {
  const other = { host: await load(bareRealm(), script), replayer: new Replayer() };
  for (const name of names.keys()) for (const at of [30, 15]) assert.deepEqual(await drawn(name, at, other), await drawn(name, at), name);
});
