// Runs scenes.tsx in Chrome with react-dom, asks Chrome about each rule of rules.json, and writes ../../observed-head.json.
//   node packages/api/test/fixtures/head/record.mjs path/to/chrome
// No pixels are compared, and nothing of ours is measured. The packages are in their builds for browsers. Only what they put into the page is written down.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";

const [chrome] = process.argv.slice(2);
if (chrome === undefined) throw new Error("Give the path of Chrome");
const here = import.meta.dirname;
const folder = mkdtempSync(join(tmpdir(), "blood-video-head-"));
const page = `
  import { createRoot } from "react-dom/client"; import { flushSync } from "react-dom"; import { SCENES, use, USES } from "./scenes.tsx";
  const RULES = ${readFileSync(join(here, "rules.json"), "utf8")};
  const sent = new Map(); let listens = false; const insert = CSSStyleSheet.prototype.insertRule, take = CSSStyleSheet.prototype.deleteRule;
  // The texts as they were given, because Chrome writes them in its own way.
  const given = new WeakMap(); const textsOf = (sheet) => given.get(sheet) ?? given.set(sheet, []).get(sheet);
  CSSStyleSheet.prototype.deleteRule = function (at) { take.call(this, at); textsOf(this).splice(at, 1); };
  CSSStyleSheet.prototype.insertRule = function (...parts) { let answer = "refused"; try { const at = insert.apply(this, parts); textsOf(this).splice(at, 0, parts[0]); answer = "taken"; return at; } finally { if (listens) sent.set(parts[0], answer); } };
  const styles = () => [...document.head.querySelectorAll("style")].map((s) => ({ attributes: [...s.attributes].map(({ name, value }) => [name, value]), rules: s.sheet.cssRules.length === textsOf(s.sheet).length ? [...textsOf(s.sheet)] : "?" }));
  const out = { browser: /Chrome\\/[\\d.]+/.exec(navigator.userAgent)[0], uses: {}, rules: [], scenes: {}, sent: [] };
  for (const name of Object.keys(USES)) out.uses[name] = use(name);
  for (const [name, text] of RULES) { const s = document.head.appendChild(document.createElement("style")); let answer = "taken"; try { insert.call(s.sheet, text, 0); } catch (e) { answer = e.name === "SyntaxError" ? "refused" : e.name; } out.rules.push([name, text, answer]); s.remove(); }
  const only = location.hash.slice(1) === "" ? null : decodeURIComponent(location.hash.slice(1));
  if (only !== null) { listens = true; const root = createRoot(document.getElementById("root")); out.scenes = [0, 1, 2, 3].map((frame) => { flushSync(() => root.render(SCENES[only](frame))); return { classes: [...document.getElementById("root").children].map((e) => e.className), styles: styles() }; }); out.sent = [...sent]; }
  out.names = Object.keys(SCENES);
  const pre = document.createElement("pre"); pre.id = "out"; pre.textContent = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(out)))); document.body.append(pre);
`;
try {
  const { outputFiles } = await build({ stdin: { contents: page.replaceAll("String.fromCharCode(...new", "Array.from(new").replace("JSON.stringify(out)))", "JSON.stringify(out)), (b) => String.fromCharCode(b)).join(\"\")"), resolveDir: here, loader: "js" }, bundle: true, write: false, format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' } });
  const file = join(folder, "page.html");
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><div id="root"></div><script>${outputFiles[0].text.replaceAll("</script", "<\\/script")}</script>`);
  const look = (scene) => {
    const out = execFileSync(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, "--virtual-time-budget=20000", "--dump-dom", `file://${file}#${encodeURIComponent(scene)}`], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
    const [, encoded] = /<pre id="out">(.*?)<\/pre>/s.exec(out) ?? [];
    if (encoded === undefined) throw new Error("The page has not finished");
    return JSON.parse(Buffer.from(encoded, "base64").toString());
  };
  const { browser, uses, rules, names } = look("");
  const [scenes, sent] = [{}, new Map()];
  for (const name of names) {
    const seen = look(name);
    scenes[name] = seen.scenes;
    for (const [text, answer] of seen.sent) sent.set(text, answer);
  }
  const what = `react-dom with @emotion/react, @emotion/styled and styled-components in ${browser} on ${process.platform} ${process.arch}. No pixels were compared.`;
  const lines = (list) => list.map((one) => `  ${JSON.stringify(one)}`).join(",\n");
  writeFileSync(join(here, "../../observed-head.json"), `{\n "what": ${JSON.stringify(what)},\n "uses": ${JSON.stringify(uses, null, 2)},\n "rules": [\n${lines(rules)}\n ],\n "sent": [\n${lines([...sent])}\n ],\n "scenes": {\n${Object.entries(scenes).map(([name, frames]) => `  ${JSON.stringify(name)}: [\n${lines(frames)}\n  ]`).join(",\n")}\n }\n}\n`);
  console.log(what, `${rules.length} rules, ${sent.size} sent by the packages, ${[...sent.values()].filter((answer) => answer !== "taken").length} of them refused`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
