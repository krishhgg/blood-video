// Records what getComputedStyle().animationName is, in animation-names.tsv: "known" or "refused" (by us), a style sheet, the style of the element
// around it, its own style, and the text. The last value in each line of CASES is what we had expected. "a string with a space" was expected
// as "a b" with quotes, all others came out as they are here.
//   node pkg/scene/testdata/record_animation_names.mjs path/to/chrome
// https://drafts.csswg.org/cssom/#resolved-values and https://drafts.csswg.org/css-animations-1/#animation-name
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const K = "@keyframes k { from { opacity: 0 } } @keyframes other { from { opacity: 0 } }";
const CASES = [
  ["nothing", "", "", "", "none"],
  ["shorthand", K, "", "animation: k 1s", "k"],
  ["with its parts", K, "", "animation: k 0.2s ease-out 0s 1 normal none", "k"],
  ["finished", K, "", "animation: k 0.01s", "k"],
  ["paused", K, "", "animation: k 1s paused", "k"],
  ["0 s", K, "", "animation: k 0s", "k"],
  ["only the name", K, "", "animation-name: k", "k"],
  ["none", K, "", "animation: none", "none"],
  ["only times", K, "", "animation: 1s", "none"],
  ["without its keyframes", "", "", "animation: unknown 1s", "unknown"],
  ["two", K, "", "animation: k 1s, other 2s", "k, other"],
  ["two without a space", K, "", "animation-name: k,other", "k, other"],
  ["one and none", K, "", "animation-name: k, none", "k, none"],
  ["twice the same", K, "", "animation-name: k, k", "k, k"],
  ["large letters", K, "", "animation-name: Fade-In_2", "Fade-In_2"],
  ["NONE", K, "", "animation-name: NONE", "none"],
  ["two hyphens", K, "", "animation-name: --k", "--k"],
  ["a string", K, "", `animation-name: "k"`, "k"],
  ["a string with a space", K, "", `animation-name: "a b"`, String.raw`a\ b`],
  ["a string none", K, "", `animation-name: "none"`, `"none"`],
  ["an escape", K, "", String.raw`animation-name: a\:b`, String.raw`a\:b`],
  ["other letters", K, "", "animation-name: größer", "größer"],
  ["a rule", K + " [title] { animation: k 1s }", "", "", "k"],
  ["style wins", K + " [title] { animation: k 1s }", "", "animation: other 1s", "other"],
  ["!important wins", K + " [title] { animation: k 1s !important }", "", "animation: other 1s", "k"],
  ["a later rule wins", K + " [title] { animation: k 1s } [title] { animation: none }", "", "", "none"],
  ["a variable", K + " [title] { --n: k; animation: var(--n) 1s }", "", "", "k"],
  ["a variable that is missing", K + " [title] { animation: var(--none) 1s }", "", "", "none"],
  ["initial", K + " [title] { animation: k 1s }", "", "animation-name: initial", "none"],
  ["inherit", K, "animation: k 1s", "animation-name: inherit", "k"],
  ["not inherited", K, "animation: k 1s", "", "none"],
  ["not displayed", K, "", "display: none; animation: k 1s", "k"],
  ["in something not displayed", K, "display: none", "animation: k 1s", "k"],
];
/** We do not say these: the name needs quotes or a backslash, or the element has no box. */
const REFUSED = new Set(["a string with a space", "a string none", "an escape", "not displayed", "in something not displayed"]);

const chrome = process.argv[2];
if (chrome === undefined) throw new Error("Give the path of Chrome");
function inPage(cases) {
  const sheet = document.head.appendChild(document.createElement("style"));
  const answers = cases.map(([, css, outer, style]) => {
    sheet.textContent = css;
    document.body.innerHTML = "<div><div title=\"i\"></div></div>";
    const around = document.body.firstChild;
    around.style.cssText = outer;
    around.firstChild.style.cssText = style;
    const computed = getComputedStyle(around.firstChild);
    return computed.animationName === computed.getPropertyValue("animation-name") ? computed.animationName : "getPropertyValue() differs";
  });
  sheet.textContent = "";
  document.body.textContent = btoa(encodeURIComponent(JSON.stringify(answers)));
}
const folder = mkdtempSync(join(tmpdir(), "blood-video-names-"));
try {
  const page = join(folder, "page.html");
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><body><script>(${inPage})(${JSON.stringify(CASES)})</script>`);
  const html = execFileSync(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${join(folder, "profile")}`, "--dump-dom", `file://${page}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const answers = JSON.parse(decodeURIComponent(Buffer.from(/<body>([\w+/=]+)<\/body>/.exec(html)[1], "base64").toString()));
  CASES.forEach(([name, , , , expected], at) => answers[at] !== expected && console.log(`${name}: expected ${expected}, got ${answers[at]}`));
  const lines = CASES.map(([name, css, outer, style], at) => [REFUSED.has(name) ? "refused" : "known", css, outer, style, answers[at]].join("\t"));
  writeFileSync(join(import.meta.dirname, "animation-names.tsv"), `${lines.join("\n")}\n`);
  console.log(execFileSync(chrome, ["--version"], { encoding: "utf8" }).trim(), process.platform, process.arch, `${lines.length} cases`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
