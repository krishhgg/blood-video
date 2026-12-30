// What a host gets for frames that fail in different ways, by the order in which a worker asks. The answers are in
// pkg/render/testdata/failed-frames.jsonl too, where pkg/render reads them.
// To write them again: WRITE=1 node --test packages/api/test/failed-frames.test.ts
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Evaluation } from "../src/connect.ts";
import { bareRealm, bundled } from "./bundle-host.ts";

const FRAMES = 16;
/** Without a picture: an error, a text that was thrown, a state that never settles, and a wait that never ends. */
const FAILED = [1, 4, 7, 10];
const PROJECT = `
import { useEffect, useState } from "react";
import { Audio, Composition, delayRender, registerRoot, useCurrentFrame } from "remotion";
const Restless = () => {
  const [n, set] = useState(0);
  useEffect(() => set(n + 1));
  return <p>{n}</p>;
};
const Waits = () => (useState(() => delayRender("data")), null);
const box = { position: "absolute", width: 8, height: 8 } as const;
const Film = () => {
  const frame = useCurrentFrame();
  if (frame === 1) throw new Error("no");
  if (frame === 4) throw "a text";
  return (
    <div style={{ ...box, width: 20, backgroundColor: "red" }}>
      <img src="damaged.png" style={box} />
      {/* Frame 2 is as frame 0. */}
      <div style={{ ...box, left: frame < 3 ? 1 : frame, backgroundColor: "blue" }} />
      {frame === 7 && <Restless />}
      {frame === 10 && <Waits />}
      {/* Made, but wrong in JavaScript and in CSS. */}
      {frame === 13 && <Audio src="a.mp3" toneFrequency={2} />}
      {frame === 13 && <div style={{ ...box, filter: "blur(2px)" }} />}
    </div>
  );
};
registerRoot(() => <Composition id="A" component={Film} width={64} height={36} fps={30} durationInFrames={${FRAMES}} />);
`;
const HOST = `{
  const timers = [];
  globalThis.setTimeout = (run) => timers.push(run);
  globalThis.bloodVideo = { connect: (project) => void (globalThis.__project = project), loaded() {} };
  globalThis.__turn = () => timers.length > 0 && (timers.shift()(), true);
}`;

/** One runtime that makes these frames, one after the other. */
async function evaluated(script: string, frames: readonly number[]) {
  const realm = bareRealm();
  realm.run(`${HOST}${script}\n;""`);
  const answers = [];
  for (const frame of frames) {
    realm.run(`globalThis.__answer = ""; __project.evaluate({ composition: "A", frame: ${frame}, props: {} }).then((answer) => {
      __answer = JSON.stringify(answer, (_, value) => value instanceof Uint8Array ? Array.from(value, (byte) => byte.toString(16).padStart(2, "0")).join("") : value);
    }); ""`);
    for (;;) {
      await realm.runJobs();
      if (realm.run("__answer") !== "") break;
      assert.equal(realm.run("__turn()"), "true", `frame ${frame} stalled`);
    }
    const { stack, ...answer } = JSON.parse(realm.run("__answer")) as Omit<Evaluation, "ops"> & { ops: string };
    // The places in a stack depend on the computer.
    answers.push({ frame, ...answer, stack: stack === null ? null : stack.split("\n")[0]! });
  }
  return answers;
}

test("each answer says whether the frame was made, in the orders of 1, 2, 4, 8 and 16 workers", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, "package.json"), "{}");
  writeFileSync(join(folder, "index.tsx"), PROJECT);
  const script = await bundled(join(folder, "index.tsx"));
  const lines: string[] = [];
  for (const workers of [1, 2, 4, 8, 16]) {
    for (let first = 0; first < workers; first++) {
      const frames = Array.from({ length: FRAMES / workers }, (_, i) => first + i * workers);
      const answers = await evaluated(script, frames);
      for (const { frame, made, diagnostics, stack } of answers) {
        assert.equal(made, !FAILED.includes(frame), `frame ${frame}, ${workers} workers`);
        assert.equal(diagnostics.some(({ severity }) => severity === "error"), !made || frame === 13, `frame ${frame}, ${workers} workers`);
        // So it cannot be the sign.
        assert.equal(stack !== null, frame === 1, `frame ${frame}, ${workers} workers`);
      }
      lines.push(JSON.stringify({ workers, answers }));
    }
  }
  const file = new URL("../../../pkg/render/testdata/failed-frames.jsonl", import.meta.url);
  if (process.env["WRITE"]) writeFileSync(file, `${lines.join("\n")}\n`);
  assert.deepEqual(readFileSync(file, "utf8").trimEnd().split("\n"), lines);
});
