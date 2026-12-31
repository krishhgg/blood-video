// Compares cases.ts with a browser. It writes nothing, because the answers are in cases.ts.
//   node packages/api/test/fixtures/computed/record.mjs path/to/chrome
// No package is loaded, and nothing of ours is measured.
import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { CASES, NOT_CSS, NOT_IN_PAGE, STILL_CSS, SVG_TAGS, TAGS } from "./cases.ts";

const chrome = process.argv[2];
if (chrome === undefined) throw new Error("Give the path of Chrome");

function inPage(cases, tags, svgTags, names) {
  const SVG = "http://www.w3.org/2000/svg";
  const answer = (element) => {
    const computed = getComputedStyle(element);
    const texts = [computed.transform, computed.opacity];
    if (computed.getPropertyValue("transform") !== texts[0] || computed.getPropertyValue("opacity") !== texts[1]) return ["getPropertyValue() differs"];
    return texts;
  };
  const ask = ({ sheet = "", tag = "div", svg = false, className, style = {}, attributes = {} }) => {
    const own = document.head.appendChild(document.createElement("style"));
    own.textContent = sheet;
    const parent = document.body.appendChild(svg ? document.createElementNS(SVG, "svg") : document.createElement("div"));
    const element = parent.appendChild(svg ? document.createElementNS(SVG, tag) : document.createElement(tag));
    if (className !== undefined) element.setAttribute("class", className);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    for (const [name, value] of Object.entries(style)) element.style.setProperty(name, value);
    const texts = answer(element);
    parent.remove();
    own.remove();
    return texts;
  };
  const answers = {
    cases: cases.map(ask),
    tags: [...tags.map((tag) => [tag, ...ask({ tag })]), ...svgTags.map((tag) => [`svg ${tag}`, ...ask({ tag, svg: true })])],
    notInPage: answer(document.createElement("div")),
    // Of an element, of the page, and of an element that says something for the name itself.
    names: names.map((name) => {
      const own = document.body.appendChild(document.createElement("div"));
      own.style[name] = "1px";
      const said = [own, document.body, document.documentElement].map((element) => {
        const computed = getComputedStyle(element);
        return [name in computed, typeof computed[name], computed.getPropertyValue(name)];
      });
      own.remove();
      return said;
    }),
  };
  document.body.textContent = btoa(JSON.stringify(answers));
}
const folder = mkdtempSync(join(tmpdir(), "blood-video-computed-"));
try {
  const page = join(folder, "page.html");
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><body><script>"use strict";(${inPage})(${[Object.values(CASES), TAGS, SVG_TAGS, [...NOT_CSS, ...STILL_CSS]].map((one) => JSON.stringify(one)).join(", ")})</script>`);
  const { stdout } = await promisify(execFile)(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, "--dump-dom", `file://${page}`], { maxBuffer: 1 << 26 });
  const answers = JSON.parse(Buffer.from(/<body>([\w+/=]+)<\/body>/.exec(stdout)[1], "base64").toString());
  const wrong = [];
  const compare = (name, expected, got) => void (JSON.stringify(expected) !== JSON.stringify(got) && wrong.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(got)}`));
  for (const [at, [name, { transform, opacity }]] of Object.entries(CASES).entries()) compare(name, [transform, opacity], answers.cases[at]);
  for (const [tag, ...texts] of answers.tags) compare(`<${tag}>`, ["none", "1"], texts);
  compare("not in the page", NOT_IN_PAGE, answers.notInPage);
  for (const [at, name] of NOT_CSS.entries()) compare(name, Array(3).fill([false, "undefined", ""]), answers.names[at]);
  for (const [at, name] of STILL_CSS.entries()) compare(name, [true, true, true], answers.names[NOT_CSS.length + at].map(([isThere, type]) => isThere && type === "string"));
  const count = Object.keys(CASES).length + answers.tags.length + 1 + NOT_CSS.length + STILL_CSS.length;
  console.log(execFileSync(chrome, ["--version"], { encoding: "utf8" }).trim(), process.platform, process.arch);
  console.log(`${count - wrong.length} of ${count} as expected`, ...wrong.map((line) => `\n${line}`));
  if (wrong.length > 0) process.exitCode = 1;
} finally {
  rmSync(folder, { recursive: true, force: true });
}
