import { useEffect, useState } from "react";
import { Composition, continueRender, delayRender, registerRoot, staticFile, useCurrentFrame } from "remotion";

const WEB = "https://example.com/data.json?key=SECRET#x";
/** Loads as the documentation of Remotion shows it, and draws what came. */
const loading = (load, hold = true) => () => {
  const frame = useCurrentFrame();
  const [handle] = useState(() => (hold ? delayRender("data") : null));
  const [text, setText] = useState("nothing");
  useEffect(() => {
    load(frame).then((value) => value, (error) => `${error.name}: ${error.message}`).then((value) => { setText(JSON.stringify(value)); if (hold) continueRender(handle); });
  }, []);
  return <p>{text}</p>;
};
const all = async (response) => ({
  ok: response.ok, status: response.status, statusText: response.statusText, type: response.type, redirected: response.redirected, headers: [...response.headers], text: await response.text(), used: response.bodyUsed,
});
const thrown = async (run) => { try { return await run(); } catch (error) { return error.name; } };

let early = "nothing";
if (globalThis.loadsEarly) fetch(staticFile("data.json")).then((r) => r.json()).then(({ a }) => { early = a; });

const scenes = {
  Web: loading(() => fetch(WEB, { headers: { "X-Key": "SECRET", Cookie: "c", authorization: "SECRET" } }).then(async (r) => ({ ...(await all(r)), url: r.url }))),
  Own: loading(() => fetch(staticFile("data.json")).then(all)),
  Without: loading(() => fetch(WEB).then((r) => r.json()), false),
  Late: () => {
    const [text, setText] = useState("nothing");
    // The hold comes just after the call.
    useEffect(() => { const answer = fetch(WEB); const handle = delayRender("x"); answer.then((r) => r.json()).then(({ n }) => { setText(String(n)); continueRender(handle); }); }, []);
    return <p>{text}</p>;
  },
  Together: loading(async (frame) => (await Promise.all([2, 0, 1].map((n) => fetch(`https://example.com/${n}?f=${frame % 2}`).then((r) => r.text())))).join()),
  Chain: loading(async () => { const { n } = await (await fetch(WEB)).json(); return (await fetch(`https://example.com/${n}`)).text(); }),
  Kinds: loading(async () => {
    const names = ["a.JSON", "a.svg", "noending", "a.lottie", "a.woff2", "with space.txt"];
    return Promise.all(names.map((name) => fetch(staticFile(name)).then((r) => r.headers.get("Content-Type"))));
  }),
  Addresses: loading(() => Promise.all(["public/data.json", "/public/data.json?a=1#b", "./public/data.json"].map((one) => fetch(one).then((r) => r.status)))),
  Head: loading(async () => { const r = await fetch(staticFile("data.json"), { method: "head" }); return [r.ok, await r.text(), r.body]; }),
  Missing: loading(async () => { const r = await fetch(staticFile("no.json")); return [r.ok, r.status, r.statusText, r.headers.get("content-type")]; }),
  MissingHead: loading(async () => { const r = await fetch(staticFile("no.json"), { method: "HEAD" }); return [r.ok, await r.text()]; }),
  MissingRead: loading(async () => (await fetch(staticFile("no.json"))).json()),
  NotFound: loading(async () => { const r = await fetch("https://example.com/404"); return [r.ok, r.status, r.statusText, await r.text()]; }),
  NoCors: loading(async () => { const r = await fetch("https://example.com/closed"); return [[...r.headers.keys()], await r.text()]; }),
  Exposed: loading(async () => [...(await fetch("https://example.com/exposed")).headers]),
  Moved: loading(async () => { const r = await fetch("https://example.com/moved"); return [r.redirected, r.url]; }),
  Down: loading(() => fetch("https://user:SECRET@example.com/down?SECRET").then(() => "wrong", (error) => [error instanceof TypeError, error.message])),
  Twice: loading(async () => { const r = await fetch(WEB); const copy = r.clone(); await r.text(); return [await thrown(() => r.json()), await thrown(() => r.clone()), copy.bodyUsed, (await copy.json()).n]; }),
  Bytes: loading(async () => [(await (await fetch(WEB)).arrayBuffer()).byteLength, (await (await fetch(WEB)).bytes())[0]]),
  NoJson: loading(async () => thrown(async () => (await fetch("https://example.com/404")).json())),
  Url: loading(() => fetch({ href: WEB, toString: () => WEB }).then((r) => r.status)),
  Window: loading(async () => [window.fetch === fetch, typeof window.fetch, new window.Headers({ a: "b" }).get("A"), (await window.fetch(WEB)) instanceof Response]),
  Aborted: loading(() => fetch(WEB, { signal: { aborted: true, reason: new RangeError("stop") } })),
  NotAborted: loading(() => fetch(WEB, { signal: undefined, cache: "no-store", credentials: "include", method: "get" }).then((r) => r.status)),
  Headers: loading(async () => {
    const one = new Headers([["B", " x "], ["a", "1"], ["b", "y"]]);
    const seen = []; one.forEach((value, name) => seen.push(name + value));
    one.set("c", 3); one.delete("A");
    return [[...one], [...new Headers(one).values()], one.has("B"), one.get("none"), seen, await thrown(() => new Headers({ "a b": "c" })), await thrown(() => new Headers({ a: "b\nc" })), await thrown(() => new Headers([["a"]])), one.getSetCookie()];
  }),
  Early: () => <p>{early}</p>,
  Post: loading(() => fetch(WEB, { method: "POST" })), Put: loading(() => fetch(staticFile("data.json"), { method: "PUT" })), WebHead: loading(() => fetch(WEB, { method: "HEAD" })),
  Body: loading(() => fetch(WEB, { body: "SECRET" })), Manual: loading(() => fetch(WEB, { redirect: "manual" })), Opaque: loading(() => fetch(WEB, { mode: "no-cors" })), Integrity: loading(() => fetch(WEB, { integrity: "sha256-x" })),
  Dots: loading(() => Promise.all(["/public/a/../data.json", "/public/./data.json", "/public/a/%2E%2e/data.json", "../public/data.json", "/../public/x/..\\data.json", "/public/.\t./public/data.json", "\0 \x1f/public/data.json\x01", "/public/a..b/..c", "/public/a%5Cb.json", "/public/a/.."].map((one) => fetch(one).then((r) => r.status)))),
  ...Object.fromEntries(["/public/../../etc/passwd", "/public/%2e%2e/%2E./etc/passwd", "/public/..\\etc/passwd", "/public/..%2f..%2Fetc/passwd", "/public/.\n./etc/passwd", "/public/..", "/public/.%2e/.%2E/etc/passwd", "/public/..%5c..%5Cetc/passwd", "/public/%2E%2e%5cetc/passwd", "x:/../public/data.json", "\\\\example.com/public/a", "\xa0/public/data.json"].map((one, i) => [`Outside${i}`, loading(() => fetch(one))])),
  Other: loading(() => fetch("/data.json?SECRET")), Data: loading(() => fetch("data:,SECRET@x")), Slashes: loading(() => fetch("//example.com/public/a")), Object: loading(() => fetch({ url: WEB })),
  Blob: loading(async () => (await fetch(WEB)).blob()), Stream: loading(async () => (await fetch(WEB)).body.getReader()), OwnUrl: loading(async () => (await fetch(staticFile("data.json"))).url), Made: loading(async () => new Response("x")),
};
registerRoot(() => [
  ...Object.entries(scenes).map(([id, component]) => <Composition key={id} id={id} component={component} width={8} height={8} fps={30} durationInFrames={9} />),
  <Composition key="Calculated" id="Calculated" component={({ n }) => <p>{n}</p>} width={8} height={8} fps={30} durationInFrames={9} calculateMetadata={async () => ({ props: await (await fetch(WEB)).json() })} />,
]);
