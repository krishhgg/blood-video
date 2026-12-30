// dangerouslySetInnerHTML on a <style>, against what react-dom 19.3.1 did in Chrome.
import { runJobs } from "./plain-engine.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement as h, type ReactNode } from "react";
import type { ReplayedNode } from "./engine-host.ts";

const { ask, Replayer } = await import("./engine-host.ts");
const api = await import("../src/index.ts");
const { engine } = await import("../src/engine.ts");
const host = { engine, runJobs, loadFont: () => null };

const raw = (value: unknown, ...children: ReactNode[]) => h("style", { dangerouslySetInnerHTML: value as never }, ...children);
const html = (value: unknown) => raw({ __html: value });
const plain = (...children: ReactNode[]) => h("style", null, ...children);
const BOTH = "Can only set one of `children` or `props.dangerouslySetInnerHTML`.";
const FORM = "`props.dangerouslySetInnerHTML` must be in the form `{__html: ...}`. Please visit https://react.dev/link/dangerously-set-inner-html for more information.";
const SYMBOL = "Cannot convert a Symbol value to a string";

/** What is there in one frame after the other, and the text of the <style> in each, or what React says. */
const cases: Record<string, [ReactNode[], (string | { error: string })[]]> = {
  text: [[html("a{}")], ["a{}"]],
  noHtmlIsRead: [[html("a &lt; <b>x</b>")], ["a &lt; <b>x</b>"]],
  values: [[html(5), html(true), html(false), html(""), html(["a", "b"]), html({ toString: () => "z" }), html(7n), html(null), html(undefined)], ["5", "true", "false", "", "a,b", "z", "7", "", ""]],
  symbol: [[html(Symbol("q"))], [{ error: SYMBOL }]],
  withChild: [[raw({ __html: "a" }, "b")], [{ error: BOTH }]],
  withEmptyChild: [[raw({ __html: "a" }, "")], [{ error: BOTH }]],
  withFalse: [[raw({ __html: "a" }, false)], [{ error: BOTH }]],
  withNull: [[raw({ __html: "a" }, null)], ["a"]],
  noObject: [[raw("a")], [{ error: FORM }]],
  noHtml: [[raw({})], [{ error: FORM }]],
  isFalse: [[raw(false)], [{ error: FORM }]],
  isNull: [[raw(null), raw(null, "b"), raw({ __html: null }, "b")], ["", "b", "b"]],
  changes: [[html("a"), html("b"), html("b"), html("")], ["a", "b", "b", ""]],
  toChildren: [[html("a"), plain("b"), html("a"), plain("b", "c"), html("d")], ["a", "b", "a", "bc", "d"]],
  goes: [[html("a"), plain(), html("a"), html(null), html("a"), raw(undefined)], ["a", "", "a", "", "a", ""]],
  breaks: [[html("a"), raw({ __html: "a" }, "b")], ["a", { error: BOTH }]],
};
api.registerRoot(() =>
  Object.entries(cases).map(([id, [steps]]) => {
    const Shows = () => steps[api.useCurrentFrame()];
    return h(api.Composition, { key: id, id, component: Shows, width: 64, height: 48, fps: 30, durationInFrames: steps.length });
  }),
);
const textOf = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");

// Messages go on from one another, whatever the composition.
const replayer = new Replayer();
for (const [id, [, wanted]] of Object.entries(cases)) {
  test(id, async () => {
    for (const [frame, one] of wanted.entries()) {
      const answer = await ask(host, { kind: "frame", composition: id, props: "{}", frame });
      if (typeof one === "string") {
        assert.ok(answer.status === "frame");
        assert.deepEqual(answer.diagnostics, []);
        assert.equal(textOf(replayer.apply(answer.bytes).tree()), one, `frame ${frame}`);
      } else {
        assert.equal(answer.status, "failed");
        assert.ok(answer.diagnostics[0]!.message.includes(one.error), answer.diagnostics[0]!.message);
      }
    }
  });
}
