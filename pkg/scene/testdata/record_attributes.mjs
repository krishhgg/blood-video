// Records which attributes change the picture of an element, for css_tests.blood.
//
//   npm ci && npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_attributes.mjs > pkg/scene/testdata/attributes.tsv
//
// React makes each element with and without the attribute, in a box of 200 x 100 px with text. "same" means that no pixel differs. The last
// column is what we decided for the attribute, not a recording.
import { createRequire } from "node:module";
import { launch } from "../../../tools/reference/lib/browser.mjs";

const from = (path) => createRequire(new URL(`../../../${path}/package.json`, import.meta.url));
const bundle = await from("packages/dev-bundler")("esbuild").build({
  stdin: {
    contents: 'export { createElement, version } from "react"; export { createRoot } from "react-dom/client"; export { flushSync } from "react-dom";',
    resolveDir: new URL("../../../packages/api", import.meta.url).pathname,
  },
  bundle: true, format: "iife", globalName: "R", write: false, define: { "process.env.NODE_ENV": '"production"' },
});

const each = (tags, props, answer) => props.flatMap(([prop, value]) => tags.map((tag) => [tag, prop, value, answer]));
const cases = [
  ...each(["div"], ["videoWidth", "videoHeight", "active", "isOpen", "variant", "gap", "whileHover"].map((prop) => [prop, "40"]), "taken"),
  ...each(["div"], [["fill", "red"], ["strokeWidth", "40"], ["data-x", "40"], ["bold", "40"], ["mt", "40"], ["font-size", "40"]], "taken"),
  ...each(["div", "span"], [
    ["color", "red"], ["size", "7"], ["width", "50"], ["height", "20"], ["type", "circle"], ["bgcolor", "red"], ["border", "5"], ["background", "/dot.png"], ["face", "monospace"],
    ["cellPadding", "9"], ["direction", "rtl"], ["wrap", "off"], ["value", "3"], ["valign", "bottom"], ["nowrap", ""], ["hspace", "9"], ["text", "red"], ["cols", "2"], ["disabled", true],
  ], "taken"),
  ...["p", "h1", "a", "li", "img"].flatMap((tag) => each([tag], [["videoWidth", "40"], ["variant", "x"]], "taken")),
  ...each(["div", "span", "p"], [["align", "right"]], "reported"), ...each(["img"], [["width", "50"], ["hspace", "20"]], "reported"),
  ["div", "hidden", true, "reported"], ["span", "dir", "rtl", "reported"], ["li", "type", "circle", "reported"],
];

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 200, height: 100 } });
await page.setContent('<!doctype html><style>body { margin: 0 }</style><div id="box" style="width: 200px; height: 100px; overflow: hidden; font: 20px sans-serif"></div>');
await page.addScriptTag({ content: bundle.outputFiles[0].text });
async function draw(tag, props) {
  const attributes = await page.evaluate(([tag, props]) => {
    const { R } = globalThis, box = document.getElementById("box");
    globalThis.made?.unmount();
    globalThis.made = R.createRoot(box);
    const src = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='30' height='30'><rect width='30' height='30' fill='green'/></svg>";
    const element = tag === "img" ? R.createElement("span", null, R.createElement("img", { src, ...props }), "text") : R.createElement(tag === "li" ? "ul" : "section", null, R.createElement(tag, props, "some text a(b)"));
    R.flushSync(() => globalThis.made.render(element));
    return [...box.firstChild.firstChild.attributes].filter(({ name }) => name !== "src").map(({ name, value }) => [name, value]);
  }, [tag, props]);
  await page.waitForTimeout(30);
  return { attributes, picture: await page.screenshot() };
}
const lines = [];
for (const [tag, prop, value, answer] of cases) {
  const without = await draw(tag, {}), { attributes, picture } = await draw(tag, { [prop]: value });
  if (attributes.length !== 1) throw new Error(`${tag} ${prop} gives ${attributes.length} attributes`);
  lines.push([tag, prop, ...attributes[0], picture.equals(without.picture) ? "same" : "other", answer].join("\t"));
}
const react = await page.evaluate(() => globalThis.R.version);
console.log(`# Element, prop, the attribute that React ${react} makes of it, value, whether the picture is the same without it, and what we do. Chromium ${browser.version()}.`);
console.log(lines.join("\n"));
await browser.close();
