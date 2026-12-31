// Asks Chrome the questions of cases.mjs and compares its answers with those that were written down before.
//   node packages/api/test/fixtures/strict/record.mjs path/to/chrome
// The page has only this script. No package is loaded, and nothing of ours is measured.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BEFORE, CASES, SEARCHED } from "./cases.mjs";

const [chrome] = process.argv.slice(2);
if (chrome === undefined) throw new Error("Give the path of Chrome");
function inPage(cases, before, searched) {
  const build = ([tag, attributes, ...inside]) => {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    element.append(...inside.map(build));
    return element;
  };
  const around = document.createElement("div");
  around.append(build(searched));
  const context = document.createElement("canvas").getContext("2d");
  const kinds = {
    text(text) {
      const { style } = document.createElement("div");
      style.cssText = `color: blue;${text}`;
      return style.width;
    },
    font(text) {
      context.font = "20px serif";
      context.font = text;
      return /[\d.]+px/.exec(context.font)[0];
    },
    media: (text) => matchMedia(text).matches,
    search: (text) => around.querySelectorAll(text).length,
    face(text) {
      const face = new FontFace("a", text);
      face.loaded.catch(() => {});
      return face.status !== "error";
    },
    weight: (weight) => new FontFace("a", "url(x.woff)", { weight }).weight,
  };
  const answers = cases.map(([kind, text]) => {
    try {
      if (!kind.startsWith("style ")) return kinds[kind](text);
      const name = kind.slice(6);
      const { style } = document.createElement("div");
      style.setProperty(name, before[name] ?? "");
      style.setProperty(name, text);
      return style.getPropertyValue(name);
    } catch (error) {
      return error.name;
    }
  });
  document.body.textContent = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(answers))));
}
const folder = mkdtempSync(join(tmpdir(), "blood-video-strict-"));
try {
  const page = join(folder, "page.html");
  const given = [CASES, BEFORE, SEARCHED].map((one) => JSON.stringify(one).replaceAll("<", "\\u003c")).join(", ");
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><body><script>"use strict";(${inPage})(${given})</script>`);
  const html = execFileSync(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, "--dump-dom", `file://${page}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const answers = JSON.parse(Buffer.from(/<body>([\w+/=]+)<\/body>/.exec(html)[1], "base64").toString());
  const show = (value) => JSON.stringify(value).replace(/[\u007f-\uffff]/g, (sign) => `\\u${sign.charCodeAt(0).toString(16).padStart(4, "0")}`);
  const wrong = CASES.flatMap(([kind, text, expected], at) => (answers[at] === expected ? [] : [`${kind} ${show(text)}: expected ${show(expected)}, got ${show(answers[at])}`]));
  console.log(`${CASES.length - wrong.length} of ${CASES.length} as expected`, ...wrong.map((line) => `\n${line}`));
  console.log(execFileSync(chrome, ["--version"], { encoding: "utf8" }).trim(), process.platform, process.arch);
  if (wrong.length > 0) process.exitCode = 1;
} finally {
  rmSync(folder, { recursive: true, force: true });
}
