// What a host gets if the project is wrong as a whole. The answers are in pkg/render/testdata/lists.jsonl too, where pkg/render reads
// them. To write them again: WRITE=1 node --test packages/api/test/list.test.ts
import { runJobs } from "./strip-globals.ts";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import type { Project } from "../src/connect.ts";

const timers: (() => void)[] = [];
let project!: Project;
Object.assign(globalThis, { setTimeout: (run: () => void) => timers.push(run), bloodVideo: { connect: (given: Project) => void (project = given), loaded: () => {} } });
await import("../src/setup.ts");
const { createElement: h, Fragment, useState } = await import("react");
const { rememberSource } = await import("../src/sources.ts");
const { Composition, delayRender, registerRoot } = await import("../src/index.ts");

const Film = () => null;
const one = (id: string, more = {}) => {
  const element = h(Composition, { key: id, id, component: Film, width: 8, height: 6, fps: 30, durationInFrames: 5, ...more });
  // As in a bundle, where JSX tells it.
  rememberSource(element.props, { file: "src/Root.tsx", line: 7, column: 3 });
  return element;
};
const Throws = () => {
  throw new Error("no");
};
const Waits = () => (useState(() => delayRender("data")), one("A"));
const roots = {
  twice: () => h(Fragment, null, one("A"), one("B"), h(Fragment, null, one("A"))),
  throws: Throws,
  waits: Waits,
  wrong: () => h(Fragment, null, one("A", { width: 0 }), one("B")),
};
let shown: keyof typeof roots = "twice";
registerRoot(() => h(roots[shown], { key: shown }));

async function settle<T>(promise: Promise<T>): Promise<T> {
  let done = false;
  promise.then(() => (done = true), () => (done = true));
  for (;;) {
    await runJobs();
    if (done) return promise;
    const timer = timers.shift();
    if (!timer) throw new Error(`Stalled: ${project.waitingFor().join()}`);
    timer();
  }
}

test("errors of the whole project reach the host with code, source, fix and stack", async () => {
  const lines: string[] = [];
  for (const name of Object.keys(roots) as (keyof typeof roots)[]) {
    shown = name;
    const list = await settle(project.compositions({ props: {} }));
    // The places in a stack depend on the computer.
    for (const entry of list) if ("stack" in entry && entry.stack !== null) entry.stack = entry.stack.split("\n")[0]!;
    lines.push(JSON.stringify({ name, list: JSON.stringify(list) }));
    // A frame of another composition, so that the next list is a new one.
    await settle(project.evaluate({ composition: "none", frame: 0, props: {} }));
  }
  const file = new URL("../../../pkg/render/testdata/lists.jsonl", import.meta.url);
  if (process.env["WRITE"]) writeFileSync(file, `${lines.join("\n")}\n`);
  assert.deepEqual(readFileSync(file, "utf8").trimEnd().split("\n"), lines);
});
