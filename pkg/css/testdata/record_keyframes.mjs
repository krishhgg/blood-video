// Records how Chromium reads `@keyframes`, for keyframes_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/css/testdata/record_keyframes.mjs > pkg/css/testdata/keyframes.tsv
//
// Each line has a style sheet and the keyframes of an animation named `a`, such as `0 top:0px; 1 top:1px`. An animation
// that finds none gives `none`. The places come from the rules that a browser keeps, and which rule counts from the
// animation itself: Chromium puts keyframes with the same place together there.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const cases = [
  ...["from { opacity: 0 } 50.5% { opacity: 0.5; top: 1px } TO { opacity: 1 }", "100%, 0% { top: 0px } 50% { top: 1px }", "50% { top: 1px } 0% { top: 2px } 50% { left: 3px }",
    "101% { top: 0px } to { top: 1px }", "-1% { top: 0px } to { top: 1px }", "x { top: 0px } to { top: 1px }", "10%, y { top: 0px } to { top: 1px }", "10 { top: 0px } to { top: 1px }", "0 { top: 0px } to { top: 1px }",
    "20% { top: 1px !important; left: 0px; nonsense: 1 }", "top: 0px; to { top: 1px }", "to { top: 1px } @media all { from { top: 0px } }", "@media all { from { top: 0px } } to { top: 1px }", "; to { top: 1px }", "from { top: 0px }; to { top: 1px }",
    "", "from {} to { top: 1px }", "+50% { top: 1px }", "5e1% { top: 1px }", ".5% { top: 1px }", "5.% { top: 1px } to { left: 1px }", "50 % { top: 1px } to { left: 1px }", "/**/50%/**/ , /**/to { top: 1px }", "from to { top: 1px } 50% { left: 1px }", "from, { top: 1px } 50% { left: 1px }",
    "fr\\6fm { top: 1px }", "0%, 0% { top: 1px }", "entry 0% { top: 1px } to { left: 1px }", "to { top: 1px; & b { top: 2px } left: 3px }", "to { top: 1px; @media all { left: 3px } }", "to { top: }", "to { --x: 1px; left: 3px }",
  ].map((body) => `@keyframes a { ${body} }`),
  "@keyframes a { to { top: 1px } } @keyframes a { to { top: 2px } }", "@keyframes a { to { top: 1px } } @layer b { @keyframes a { to { top: 2px } } }", "@layer b { @keyframes a { to { top: 1px } } } @keyframes a { to { top: 2px } }",
  "@layer b, c; @layer c { @keyframes a { to { top: 1px } } } @layer b { @keyframes a { to { top: 2px } } }", "@layer b, c; @layer b { @keyframes a { to { top: 1px } } } @layer c { @keyframes a { to { top: 2px } } }",
  "@media print { @keyframes a { to { top: 1px } } }", "@keyframes a { to { top: 1px } } @-webkit-keyframes a { to { top: 2px } }", "@-webkit-keyframes a { to { top: 1px } } @keyframes a { to { top: 2px } }", "@keyframes a { to { top: 1px } } @keyframes a {}", "@keyframes A { to { top: 1px } }",
  "@layer b { @keyframes a { to { top: 1px } } } @-webkit-keyframes a { to { top: 2px } }", "@layer b { @-webkit-keyframes a { to { top: 1px } } } @-webkit-keyframes a { to { top: 2px } }",
  "@supports (top: 0) { @keyframes a { to { top: 1px } } }",
];
const browser = await launch();
const page = await browser.newPage();
const lines = [];
for (const css of cases) {
  await page.setContent(`<!doctype html><style></style><div style="animation: a 1s"></div>`);
  lines.push(await page.evaluate((css) => {
    document.querySelector("style").textContent = css;
    const rules = (list) => [...list].flatMap((r) => r instanceof CSSKeyframesRule ? [r] : r.cssRules ? rules(r.cssRules) : []);
    const all = rules(document.styleSheets[0].cssRules);
    const [animation] = document.querySelector("div").getAnimations();
    if (!animation) return `${css}\tnone`;
    const own = (f) => Object.entries(f).filter(([k]) => !["offset", "computedOffset", "easing", "composite"].includes(k)).map(([k, v]) => `${k}:${v}`);
    if (all.length > 1) return `${css}\t${animation.effect.getKeyframes().filter((f) => f.offset === 1).map((f) => `1 ${own(f)}`).join("; ")}`;
    const frames = [...all[0].cssRules].flatMap((r) => r.keyText.split(",").map((k) => [parseFloat(k), [...r.style].filter((p) => !r.style.getPropertyPriority(p)).map((p) => `${p}:${r.style.getPropertyValue(p)}`).join(",")]));
    return `${css}\t${frames.sort((a, b) => a[0] - b[0]).map(([at, d]) => `${at} ${d}`).join("; ")}`;
  }, css));
}
await browser.close();
console.log(lines.join("\n"));
