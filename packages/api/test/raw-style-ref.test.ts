// A <style> whose text a ref has written, and whose dangerouslySetInnerHTML changes after that. The time follows the video, so elements stay.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode } from "./engine-host.ts";

const textOf = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");

test("React gives a <style> its new HTML text after a ref has written another, and leaves that one if the HTML stays", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, "package.json"), "{}");
  writeFileSync(join(folder, "index.jsx"), `
    import { useLayoutEffect, useRef } from "react";
    import { Composition, registerRoot, useCurrentFrame } from "remotion";
    const Sheet = () => {
      const frame = useCurrentFrame(); const ref = useRef(null);
      useLayoutEffect(() => { if (frame === 1) ref.current.textContent = "own{}"; }, [frame]);
      return <style ref={ref} dangerouslySetInnerHTML={{ __html: frame < 3 ? "a{}" : "b{}" }} />;
    };
    registerRoot(() => <Composition id="Sheet" component={Sheet} width={6} height={4} fps={30} durationInFrames={9} />);
  `);
  const host = await load(bareRealm(), `globalThis.bloodVideo = { time: "video", styles: "" };\n${await bundled(join(folder, "index.jsx"))}`);
  const replayer = new Replayer();
  const seen: string[] = [];
  for (let frame = 0; frame < 5; frame++) {
    const answer = await ask(host, { kind: "frame", composition: "Sheet", props: "{}", frame });
    assert.ok(answer.status === "frame", JSON.stringify(answer.diagnostics));
    assert.deepEqual(answer.diagnostics.filter(({ severity }) => severity === "error"), []);
    seen.push(textOf(replayer.apply(answer.bytes).tree()));
  }
  assert.deepEqual(seen, ["a{}", "own{}", "own{}", "b{}", "b{}"]);
});
