// fetch() with a host that loads files. The answers come from the list below, never from the web.
// Sources: https://fetch.spec.whatwg.org, https://www.remotion.dev/docs/data-fetching, and what src/fetch.ts marks as recorded.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer, shuffled } from "./engine-host.ts";

const script = await bundled(join(import.meta.dirname, "fixtures/fetch/src/index.jsx"));
/** Runs inside the engine. It keeps every list of requests, and gives bodies only by their number. */
const HOST = `(() => {
  const cors = ["access-control-allow-origin", "*"];
  const bodies = [], number = (text) => bodies.push(text) - 1;
  const web = (url) => {
    const path = /^https:\\/\\/[^/]*(\\/[^?#]*)/.exec(url)[1];
    const answer = (status, statusText, headers, text, more) => ({ status, statusText, url: url.replace(/#.*/, ""), redirected: false, headers, body: number(text), ...more });
    if (path === "/data.json") return answer(200, "OK", [cors, ["content-type", "application/json"], ["x-own", "1"], ["cache-control", "a"], ["cache-control", "b"]], '{"n":7}');
    if (path === "/404") return answer(404, "Not Found", [cors], "gone");
    if (path === "/closed") return answer(200, "OK", [["content-type", "text/plain"], ["x-own", "1"], ["access-control-allow-origin", "https://other.example"]], "closed");
    if (path === "/exposed") return answer(200, "OK", [["access-control-allow-origin", "http://localhost:3000"], ["access-control-expose-headers", "X-Own, other"], ["x-own", "1"], ["x-not", "2"]], "");
    if (path === "/moved") return answer(200, "OK", [cors], "", { url: "https://example.com/new", redirected: true });
    if (path === "/down") return { failed: "example.com does not answer" };
    return answer(200, "OK", [cors], path);
  };
  const files = { "/public/data.json": '{"a":1}\\n' };
  const own = (url) => (url.includes("no.json") ? { status: 404, url, headers: [], body: number("SECRET") } : { status: 200, url, headers: [["content-length", "8"]], body: number(files[url] ?? "x") });
  globalThis.asked = [];
  return {
    fetch(text) { const all = JSON.parse(text); asked.push(all); return JSON.stringify(all.map(({ url }) => (url.startsWith("/public/") ? own(url) : web(url)))); },
    body: (at, asText) => (asText ? bodies[at] : Uint8Array.from(bodies[at], (c) => c.charCodeAt(0)).buffer),
  };
})()`;
const open = (given = "", realm = bareRealm()) => load(realm, `globalThis.bloodVideo = { ...${HOST}, ${given} }; ${script}`);

async function show(composition: string, frame = 0, given = "", realm = bareRealm()) {
  const result = await ask(await open(given, realm), { kind: "frame", composition, frame, props: "{}" });
  const asked = JSON.parse(realm.run("JSON.stringify(asked)")) as { url: string; headers: [string, string][] }[][];
  const found = result.diagnostics.map(({ code, severity, feature, message }) => `${severity} ${code} ${feature}: ${message}`);
  assert.ok(!JSON.stringify(result.diagnostics).includes("SECRET"), JSON.stringify(result.diagnostics));
  const text = result.status === "frame" ? new Replayer().apply(result.bytes).tree()[0]!.children![0]!.text! : null;
  return { value: text === null || !/^[["{]/.test(text) ? text : JSON.parse(text), asked, found, status: result.status };
}

test("the answer of a server is in the frame that asked, in every engine", async () => {
  const quickjs = await quickJsRealm();
  try {
    for (const realm of [bareRealm(), quickjs]) {
      const { value, asked, found } = await show("Web", 0, "", realm);
      assert.deepEqual(found, []);
      const headers = [["cache-control", "a, b"], ["content-type", "application/json"]];
      assert.deepEqual(value, { ok: true, status: 200, statusText: "OK", type: "cors", redirected: false, headers, text: '{"n":7}', used: true, url: "https://example.com/data.json?key=SECRET" });
      // A browser does not let a page set a cookie.
      assert.deepEqual(asked, [[{ url: "https://example.com/data.json?key=SECRET#x", headers: [["authorization", "SECRET"], ["x-key", "SECRET"]] }]]);
    }
  } finally {
    quickjs.dispose();
  }
});

test("a file in public/ answers as in Remotion", async () => {
  const { value, asked, found } = await show("Own");
  assert.deepEqual([value, asked, found], [
    { ok: true, status: 200, statusText: "OK", type: "basic", redirected: false, headers: [["content-length", "8"], ["content-type", "application/json; charset=utf-8"]], text: '{"a":1}\n', used: true },
    [[{ url: "/public/data.json", headers: [] }]],
    [],
  ]);
  assert.deepEqual((await show("Kinds")).value, ["application/json; charset=utf-8", "image/svg+xml", null, null, "font/woff2", "text/plain; charset=utf-8"]);
  assert.deepEqual((await show("Addresses")).value, [200, 200, 200]);
  assert.deepEqual((await show("Addresses")).asked, [["", "", ""].map(() => ({ url: "/public/data.json", headers: [] }))]);
  assert.deepEqual((await show("Head")).value, [true, "", null]);
});

test("the host gets the address of a file without dots, and none that leads out of public/", async () => {
  const { asked, found } = await show("Dots");
  assert.deepEqual([asked.flat().map(({ url }) => url), found], [[...Array.from({ length: 7 }, () => "/public/data.json"), "/public/a..b/..c", "/public/a%5Cb.json", "/public/"], []]);
  for (let i = 0; i < 12; i++) {
    const { asked: none, found: said } = await show(`Outside${i}`);
    assert.deepEqual([none, said.length], [[], 1], String(i));
    assert.match(said[0]!, /^error BV3040 fetch\(.*\): this is no file in public\/ and no address on the web/, String(i));
  }
});

test("a file that is not in public/ has the status 404 and a warning", async () => {
  const warning = 'warning BV3041 fetch("/public/no.json"): this file is not in public/, so the project gets the status 404';
  for (const [scene, value] of [["Missing", [false, 404, "Not Found", "application/json"]], ["MissingHead", [false, ""]]] as const) {
    assert.deepEqual([(await show(scene)).value, (await show(scene)).found], [value, [warning]]);
  }
  const { found } = await show("MissingRead");
  assert.deepEqual(found, [warning, 'error BV3040 fetch("/public/no.json"): the project reads the content of a file that is not in public/']);
});

test("without delayRender() every frame has the answer, and there is a warning", async () => {
  for (const frame of [0, 5]) {
    const { value, found } = await show("Without", frame);
    assert.deepEqual(value, { n: 7 });
    assert.equal(found.length, 1);
    assert.match(found[0]!, /^warning BV3041 fetch\("https:\/\/example\.com\/data\.json\?…"\): nothing holds the frame while this loads/);
  }
  const late = await show("Late");
  assert.deepEqual([late.value, late.found], ["7", []]);
});

test("requests of one moment go out together, and their answers keep the order", async () => {
  const { value, asked } = await show("Together", 3);
  assert.equal(value, "/2,/0,/1");
  assert.deepEqual(asked.map((all) => all.map(({ url }) => url)), [["https://example.com/2?f=1", "https://example.com/0?f=1", "https://example.com/1?f=1"]]);
  const chain = await show("Chain");
  assert.deepEqual([chain.value, chain.asked.length, chain.found], ["/7", 2, []]);
});

test("what a server says or does not say is in the diagnostics", async () => {
  const notFound = await show("NotFound");
  assert.deepEqual([notFound.value, notFound.found], [[false, 404, "Not Found", "gone"], ['warning BV3041 fetch("https://example.com/404"): the server answered with the status 404, and the project gets this same answer each time it asks in this render']]);
  const closed = await show("NoCors");
  assert.deepEqual(closed.value, [["content-type"], "closed"]);
  assert.match(closed.found.join(), /^warning BV3041 fetch\("https:\/\/example\.com\/closed"\): this server does not let other pages read its answer/);
  const exposed = await show("Exposed");
  assert.deepEqual([exposed.value, exposed.found], [[["x-own", "1"]], []]);
  assert.deepEqual((await show("Moved")).value, [true, "https://example.com/new"]);
  const down = await show("Down");
  assert.deepEqual([down.value, down.found], [[true, "Failed to fetch"], ['error BV3040 fetch("https://…example.com/down?…"): example.com does not answer']]);
});

test("a body is read once, and a copy has its own", async () => {
  assert.deepEqual((await show("Twice")).value, ["TypeError", "TypeError", false, 7]);
  assert.deepEqual((await show("Bytes")).value, [7, 123]);
  assert.equal((await show("NoJson")).value, "SyntaxError");
});

test("addresses, options and headers work as in a browser", async () => {
  for (const [scene, value] of Object.entries({
    Url: "200",
    Window: [true, "function", "b", true],
    Aborted: "RangeError: stop",
    NotAborted: "200",
    Headers: [[["b", "x, y"], ["c", "3"]], ["x, y", "3"], true, null, ["a1", "bx, y"], "TypeError", "TypeError", "TypeError", []],
  })) {
    const { value: got, found } = await show(scene);
    assert.deepEqual([got, found], [value, []], scene);
  }
  assert.deepEqual((await show("Aborted")).asked, []);
});

test("what is not supported is an error by name, also if the project catches it, and nothing is sent", async () => {
  const web = 'fetch("https://example.com/data.json?…")';
  for (const [scene, expected] of Object.entries({
    Post: `BV3003 ${web} with method "POST"`, Put: 'BV3003 fetch("/public/data.json") with method "PUT"', WebHead: `BV3003 ${web} with method "HEAD"`, Body: `BV3003 ${web} with body`,
    Manual: `BV3003 ${web} with redirect "manual"`, Opaque: `BV3003 ${web} with mode "no-cors"`, Integrity: `BV3003 ${web} with integrity`,
    Other: 'BV3040 fetch("/data.json?…")', Data: 'BV3040 fetch("…x")', Slashes: 'BV3040 fetch("//example.com/public/a")', Object: "BV3003 fetch() with an object",
    Made: "BV3003 new Response()",
  })) {
    const { found, asked } = await show(scene);
    assert.equal(found.length, 1, scene);
    assert.ok(found[0]!.startsWith(`error ${expected}: `), found[0]);
    assert.deepEqual(asked, [], scene);
  }
  for (const [scene, expected] of [["Blob", "blob() of a Response"], ["Stream", "the body of a Response as a stream"], ["OwnUrl", 'the url of fetch("/public/data.json")']] as const) {
    const { found } = await show(scene);
    assert.ok(found.length === 1 && found[0]!.startsWith(`error BV3003 ${expected}: `), found.join());
  }
});

test("the top of a module can load a file, and every frame has it", async () => {
  const realm = bareRealm();
  realm.run("globalThis.loadsEarly = true");
  const { value, found } = await show("Early", 4, "", realm);
  assert.equal(value, "1");
  assert.match(found.join(), /^warning BV3041 fetch\("\/public\/data\.json"\): nothing holds the frame/);
});

test("calculateMetadata() needs no delayRender()", async () => {
  const result = await ask(await open(), { kind: "list", composition: "Calculated", props: "{}" });
  assert.ok(result.status === "compositions");
  const { metadata, diagnostics } = result.compositions.find(({ id }) => id === "Calculated")!;
  assert.deepEqual([diagnostics, result.diagnostics], [[], []]);
  assert.match(metadata!, /"n":7/);
});

test("frames are the same in any order, and if the time follows the video", async () => {
  const scenes = ["Web", "Together", "Chain", "Missing", "Window"];
  for (const scene of scenes) {
    const alone = [];
    for (let frame = 0; frame < 9; frame++) alone.push((await show(scene, frame)).value);
    const host = await open();
    const replayer = new Replayer();
    for (const frame of shuffled([0, 1, 2, 3, 4, 5, 6, 7, 8], 7)) {
      const result = await ask(host, { kind: "frame", composition: scene, frame, props: "{}" });
      assert.ok(result.status === "frame");
      const text = replayer.apply(result.bytes).tree()[0]!.children![0]!.text!;
      assert.deepEqual(JSON.parse(text), alone[frame], `${scene} ${frame}`);
    }
    const inTime = await show(scene, 0, 'time: "video"');
    assert.deepEqual([inTime.value, inTime.found], [alone[0], (await show(scene)).found]);
  }
});

test("without a host that loads files, fetch() is missing by name", async () => {
  const result = await ask(await load(bareRealm(), script), { kind: "frame", composition: "Web", frame: 0, props: "{}" });
  assert.match(JSON.stringify(result.diagnostics), /BV3007.*fetch/);
});

test("an answer of the host that makes no sense is an error, never a picture", async () => {
  for (const answer of ['"no json"', '"[]"', '(() => { throw new Error("broken") })()']) {
    const { found } = await show("Web", 0, `fetch: () => ${answer}`);
    assert.match(found.join(), /^error BV3040 fetch\("https:\/\/example\.com\/data\.json\?…"\): /);
  }
});
