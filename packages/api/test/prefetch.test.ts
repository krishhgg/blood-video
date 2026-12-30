// prefetch() and @remotion/preload. observed-prefetch.json holds what version 4.0.550 returned in a render.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, frame, type Host, type ReplayedNode, Replayer } from "./engine-host.ts";

const observed: {
  prefetch: { name: string; value?: string; throws?: true }[];
  hints: { names: string[]; addresses: string[]; each: object };
  resolveRedirect: { key: string; end: string }[];
} = JSON.parse(readFileSync(new URL("observed-prefetch.json", import.meta.url), "utf8"));

/** Bundles the code, then uses it in V8 and in QuickJS. */
async function inBoth(t: TestContext, code: string, use: (host: Host, engine: string) => Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), "blood-video-prefetch-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "package.json"), "{}");
  writeFileSync(
    join(root, "index.ts"),
    `// @ts-nocheck
    import { createElement, useEffect, useState } from "react";
    import { cancelRender, Composition, continueRender, delayRender, Img, prefetch, registerRoot, staticFile } from "remotion";
    import * as preload from "@remotion/preload";
    let Shows = () => null;
    const sources = { local: staticFile("dot.png"), missingLocal: staticFile("none.png"), remote: "http://example.com/ok.png", redirect: "http://example.com/redirect", noCors: "http://example.com/nocors.png", none: "http://example.com/404", dead: "http://127.0.0.1:9/x.png", hash: "http://example.com/ok.png#t=1", data: "data:image/png;base64,AAAA", empty: "", relative: "dot.png", undefined: undefined, number: 5, null: null };
    /** Shows what the work gives, as soon as it is there. */
    const showing = (work) => () => {
      const [text, setText] = useState(null);
      const [handle] = useState(() => delayRender());
      useEffect(() => void work().then((found) => { setText(JSON.stringify(found)); continueRender(handle); }, (error) => { try { cancelRender(error); } catch {} }), []);
      return text;
    };
    ${code}
    registerRoot(() => createElement(Composition, { id: "Shows", component: Shows, width: 6, height: 4, fps: 30, durationInFrames: 9 }));`,
  );
  const text = await bundled(join(root, "index.ts"));
  await use(await load(bareRealm(), text), "V8");
  const realm = await quickJsRealm();
  try {
    await use(await load(realm, text), "QuickJS");
  } finally {
    realm.dispose();
  }
}
const textOf = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");
const shown = (bytes: Uint8Array) => JSON.parse(textOf(new Replayer().apply(bytes).tree()));
/** Also of a frame that could not be made. */
const problems = async (host: Host) => (await ask(host, { kind: "frame", composition: "Shows", props: "{}", frame: 0 })).diagnostics;
const codes = (diagnostics: { code: string; severity: string; feature: string }[]) => diagnostics.map(({ code, severity, feature }) => `${severity} ${code} ${feature}`);

test("prefetch() returns what was recorded", async (t) => {
  const code = `
    const options = { base64: { method: "base64" }, blob: { method: "blob-url" }, odd: { method: "odd" }, type: { contentType: "video/mp4" }, nullOptions: null };
    const one = async (name, src, option) => {
      const out = { name };
      let progress = 0;
      try {
        const result = prefetch(src, option === null ? null : { ...option, onProgress: () => progress++ });
        const said = (value) => value === undefined ? "#undefined" : value === src ? "#same src" : value.replace("http://example.com", "BASE");
        out.keys = Object.keys(result).sort();
        const first = result.waitUntilDone();
        out.samePromise = first === result.waitUntilDone();
        let done = false;
        first.then(() => { done = true; });
        for (let turn = 0; turn < 20; turn++) await null;
        out.microtasks = done ? "within 20" : "later";
        out.value = said(await first);
        out.free = said(result.free());
        out.freeAgain = said(result.free());
        out.afterFree = said(await result.waitUntilDone());
        const second = prefetch(src);
        second.free();
        out.freedFirst = said(await second.waitUntilDone());
      } catch { out.throws = true; }
      return { ...out, progress };
    };
    Shows = showing(async () => {
      const all = [];
      for (const [name, src] of Object.entries(sources)) all.push(await one(name, src));
      for (const [name, option] of Object.entries(options)) all.push(await one("option " + name, sources.local, option));
      return all;
    });`;
  await inBoth(t, code, async (host, engine) => {
    const { bytes, diagnostics } = await frame(host, "Shows", 0);
    assert.deepEqual(diagnostics, [], engine);
    assert.deepEqual(shown(bytes), observed.prefetch, engine);
  });
});

test("the address from prefetch() can be used in the same frame", async (t) => {
  const code = `
    const { waitUntilDone } = prefetch(staticFile("dot.png"));
    Shows = () => {
      const [src, setSrc] = useState(null);
      const [handle] = useState(() => delayRender());
      useEffect(() => void waitUntilDone().then((found) => { setSrc(found); continueRender(handle); }), []);
      return src && createElement("p", null, JSON.stringify(src));
    };`;
  await inBoth(t, code, async (host, engine) => {
    const replayer = new Replayer();
    for (const at of [3, 0, 8]) {
      const { bytes, diagnostics } = await frame(host, "Shows", at);
      assert.deepEqual([JSON.parse(textOf(replayer.apply(bytes).tree())), diagnostics], ["/public/dot.png", []], `${engine}, ${at}`);
    }
  });
});

test("nobody can take a prefetched file for a loaded one: fetch() still says that it cannot load it", async (t) => {
  const code = (first: string) => `Shows = showing(async () => { ${first}; const answer = await fetch("https://example.com/a.json"); return answer.ok; });`;
  const seen: string[][] = [];
  for (const first of ["", 'await prefetch("https://example.com/a.json").waitUntilDone()']) {
    await inBoth(t, code(first), async (host) => {
      const diagnostics = await problems(host);
      assert.ok(diagnostics.some(({ severity }) => severity === "error"));
      seen.push(diagnostics.map(({ code, message }) => `${code} ${message}`));
    });
  }
  assert.match(seen[0]!.join(), /fetch/);
  assert.deepEqual(seen.slice(2), seen.slice(0, 2));
});

test("the hints of @remotion/preload do nothing", async (t) => {
  const code = `
    const said = (value) => value === undefined ? "#undefined" : typeof value === "function" ? "#function" : value;
    const names = Object.keys(preload).filter((name) => name !== "resolveRedirect").sort();
    const each = names.flatMap((name) => Object.values(sources).map((src) => {
      const undo = preload[name](src);
      return { returns: said(undo), undo: said(undo()), again: said(undo()) };
    }));
    Shows = () => JSON.stringify({ names, addresses: Object.keys(sources), each });`;
  await inBoth(t, code, async (host, engine) => {
    const { bytes, diagnostics } = await frame(host, "Shows", 0);
    assert.deepEqual(diagnostics, [], engine);
    const { names, addresses, each } = shown(bytes);
    assert.deepEqual([names, addresses], [observed.hints.names, observed.hints.addresses], engine);
    assert.deepEqual(each, Array(names.length * addresses.length).fill(observed.hints.each), engine);
  });
});

test("resolveRedirect() gives back an address of the project, and is an error for one that needs a server", async (t) => {
  // The recorded page has a server of its own in front of the addresses in public/.
  const recorded = (which: string) => observed.resolveRedirect.find(({ key }) => key === which)!.end.replace("http://localhost:3000", "");
  const local = `Shows = showing(async () => ({
    local: await preload.resolveRedirect(sources.local), missingLocal: await preload.resolveRedirect(sources.missingLocal),
    data: (await preload.resolveRedirect(sources.data)) === sources.data ? "#same src" : "another", hash: await preload.resolveRedirect(sources.local + "#t=1") }));`;
  await inBoth(t, local, async (host, engine) => {
    const { bytes, diagnostics } = await frame(host, "Shows", 0);
    assert.deepEqual(diagnostics, [], engine);
    assert.deepEqual(shown(bytes), { local: recorded("local"), missingLocal: recorded("missingLocal"), data: recorded("data"), hash: "/public/dot.png" }, engine);
  });
  for (const src of ['"https://example.com/a.mp4"', '"//example.com/a.mp4"', '"a.mp4"', '""', "undefined"]) {
    // The project catches it, as the documentation shows.
    await inBoth(t, `Shows = showing(() => preload.resolveRedirect(${src}).catch(() => "caught"));`, async (host, engine) => {
      const diagnostics = await problems(host);
      assert.deepEqual(codes(diagnostics), ["error BV3003 resolveRedirect() of @remotion/preload"], `${engine}, ${src}`);
    });
  }
});

test("a src that is not a text is an error where it is written", async (t) => {
  await inBoth(t, "Shows = () => { prefetch(undefined); return null; };", async (host, engine) => {
    const diagnostics = await problems(host);
    assert.match(diagnostics.map(({ code, message }) => `${code} ${message}`).join(), /^BV3001 .*prefetch\(\) needs the address of a file as a text, but got undefined/, engine);
  });
});
