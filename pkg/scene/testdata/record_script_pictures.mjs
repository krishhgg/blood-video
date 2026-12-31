// Records whether an element is drawn in the same way with an animation that a script started as with one of a style sheet.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_script_pictures.mjs > pkg/scene/testdata/script-pictures.tsv
//
// Each line: what is animated, what is in the element, and then for each way the letter of the first way with the same picture,
// and how far it is from the first way at most (of 255). A new letter is a new picture. The value is the same in all ways:
//   style: in the inline style, without an animation     css, css-paused, css-ended: @keyframes from the value to itself
//   script, script-paused, script-ended: element.animate() from the value to itself      css-middle, script-middle: paused between two other values
// The ended ones keep their value with `fill: forwards`. script-over has none, and the value in the inline style.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";
const { PNG } = createRequire(new URL("../../../tools/reference/package.json", import.meta.url))("pngjs");
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 260, height: 160 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(`${REPO}/fixtures/layout/block-flow.html`).href);
await page.evaluate(() => document.fonts.ready);
// The property, its value, and two values with the same distance to it. The number is where between them it lies.
const animated = [
  ["transform", "rotate(23.4deg)", "rotate(0deg)", "rotate(46.8deg)"], ["transform", "rotate(2.3deg)", "rotate(0deg)", "rotate(4.6deg)"],
  ["transform", "translate(10.4px, 3.7px)", "translate(0px, 0px)", "translate(20.8px, 7.4px)"], ["transform", "scale(1.13)", "scale(1)", "scale(1.26)"],
  ["transform", "scale(1)", "scale(0.5)", "scale(1.5)"], ["transform", "translate(0px, 0px)", "translate(-8px, -8px)", "translate(8px, 8px)"],
  ["transform", "rotate(0deg)", "rotate(-20deg)", "rotate(20deg)"],
  ["opacity", "0.7", "0.4", "1"], ["opacity", "1", null, null], ["filter", "blur(2px)", "blur(0px)", "blur(4px)"], ["filter", "brightness(0.8)", "brightness(0.6)", "brightness(1)"], ["filter", "brightness(1)", "brightness(0.5)", "brightness(1.5)"],
];
const letters = "SPINNING".split("").map((c, i) => `<span style="position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%) rotate(${i * 45}deg) translateY(-34px)">${c}</span>`).join("");
const inside = { box: "", text: "River keeps", ring: letters, backdrop: "River keeps" };
const ways = ["style", "css", "css-paused", "css-ended", "script", "script-paused", "script-ended", "script-over", "css-middle", "script-middle"];
const show = async ([name, value, from, to], what, way) => {
  await page.evaluate(([name, value, from, to, what, content, way]) => {
    const middle = way === "css-middle"; const own = way === "style" || way === "script-over" ? `${name}: ${value};` : way.startsWith("css") ? `animation: a ${way === "css-ended" ? "1ms" : "1000s"} linear ${way === "css-paused" || middle ? "paused" : ""} forwards;${middle ? " animation-delay: -500s;" : ""}` : "";
    document.body.innerHTML = `<style>@keyframes a { from { ${name}: ${middle ? from : value} } to { ${name}: ${middle ? to : value} } }</style><div style="position: absolute; inset: 0; background: repeating-linear-gradient(90deg, #fff 0 7px, #9bd 7px 14px)"></div>
      <div id="e" style="position: absolute; left: 60.328px; top: 40.6px; width: 111.344px; height: 71.7px; font: 15px/1.3 'PT Serif'; color: #000; border: 1px solid #a00; ${what === "ring" ? "" : what === "backdrop" ? "background: rgb(255 255 255 / 0.4); backdrop-filter: blur(3px);" : "background: #fd6;"} ${own}">${content}</div>`;
    const e = document.getElementById("e"), options = { duration: way === "script-ended" || way === "script-over" ? 1 : 1000000, fill: way === "script-over" ? "none" : "forwards", easing: "linear" };
    if (way.startsWith("script")) {
      const a = e.animate({ [name]: way === "script-middle" ? [from, to] : [value, value] }, options);
      if (way === "script-paused" || way === "script-middle") { a.pause(); a.currentTime = 500000; }
    }
  }, [name, value, from, to, what, inside[what], way]);
  // Until an animation has started, and the ended ones are over.
  await page.waitForTimeout(150);
  const state = await page.evaluate((way) => { const all = document.getAnimations().map((a) => a.playState); return way === "style" || way === "script-over" ? all.length === 0 : all[0] === (way.endsWith("ended") ? "finished" : /paused|middle/.test(way) ? "paused" : "running"); }, way);
  if (!state) throw new Error(`${way} is not in its state`);
  return PNG.sync.read(await page.screenshot()).data;
};
const far = (a, b) => { let most = 0; for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i])); return most; };
console.log(["property", "value", "inside", ...ways].join("\t"));
for (const one of animated) for (const what of Object.keys(inside)) {
  const seen = [], row = [];
  for (const way of ways) {
    if (way.endsWith("middle") && one[2] === null) { row.push("-"); continue; }
    const got = await show(one, what, way);
    let at = seen.findIndex((s) => far(s, got) === 0);
    if (at === -1) at = seen.push(got) - 1;
    row.push(`${String.fromCharCode(97 + at)} ${far(seen[0], got)}`);
  }
  console.log([one[0], one[1], what, ...row].join("\t"));
}
await browser.close();
