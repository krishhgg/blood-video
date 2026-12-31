// Styles and attributes against what react-dom writes for the same props.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Content, contentOf, hasId } from "../src/style.ts";

// Development mode would print warnings about the odd values below.
process.env["NODE_ENV"] = "production";
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");

const plain = (text: string) => text.replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

function reactDom(tag: string, props: object) {
  const html = /^<[\w-]+((?:\s[^\s=>]+="[^"]*")*)\s*\/?>/.exec(renderToStaticMarkup(createElement(tag, props)));
  assert.ok(html, `${tag} gives one element`);
  const attributes = new Map([...html[1]!.matchAll(/\s([^\s=]+)="([^"]*)"/g)].map(([, name, value]): [string, string] => [name!, plain(value!)]));
  const [className = "", style = ""] = [attributes.get("class"), attributes.get("style")];
  attributes.delete("class");
  attributes.delete("style");
  return { className, style, attributes: [...attributes].sort() };
}
function ours(tag: string, props: Record<string, unknown>) {
  const { className, style, attributes, problems } = contentOf(tag, props, null);
  assert.deepEqual(problems, []);
  return { className, style: style.names.map((name, at) => `${name}:${style.values[at]}`).join(";"), attributes: [...attributes].sort() };
}
const same = (tag: string, props: Record<string, unknown>) => assert.deepEqual(ours(tag, props), reactDom(tag, props), `${tag} ${JSON.stringify(props)}`);

const UNITLESS = `animationIterationCount aspectRatio borderImageOutset borderImageSlice borderImageWidth boxFlex boxFlexGroup boxOrdinalGroup columnCount columns flex flexGrow
  flexPositive flexShrink flexNegative flexOrder gridArea gridRow gridRowEnd gridRowSpan gridRowStart gridColumn gridColumnEnd gridColumnSpan gridColumnStart fontWeight
  lineClamp lineHeight opacity order orphans scale tabSize widows zIndex zoom fillOpacity floodOpacity stopOpacity strokeDasharray strokeDashoffset strokeMiterlimit
  strokeOpacity strokeWidth MozAnimationIterationCount MozBoxFlex MozBoxFlexGroup MozLineClamp msAnimationIterationCount msFlex msZoom msFlexPositive msGridColumns msGridRows
  WebkitAnimationIterationCount WebkitBoxFlex WebkitBoxFlexGroup WebkitBoxOrdinalGroup WebkitColumnCount WebkitColumns WebkitFlex WebkitFlexPositive WebkitLineClamp`.split(/\s+/);
const PIXELS = "width height top marginTop paddingInlineStart borderTopLeftRadius fontSize letterSpacing gap rowGap flexBasis outlineOffset translate rotate perspective inset WebkitTextStrokeWidth msTransformOrigin strokeSomething".split(" ");

test("numbers get px, except where CSS has no unit", () => {
  for (const name of [...UNITLESS, ...PIXELS]) for (const value of [0, -0, 1, -2.5, 1e21, 1e-7]) same("div", { style: { [name]: value } });
});

test("names, custom properties and values that are left out", () => {
  same("div", { style: { backgroundColor: "red", WebkitTransform: "none", MozAppearance: "none", msFilter: "x", OTransition: "all", "--Accent-Color": 5, "--x": " a " } });
  // Only the server version of react-dom calls it css-float. In a page React sets style.cssFloat, which is float.
  assert.equal(ours("div", { style: { cssFloat: "left" } }).style, "float:left");
  assert.equal(ours("div", { style: { "": "x", color: "red" } }).style, "color:red");
  same("div", { style: { color: null, background: undefined, width: true, height: false, margin: "", padding: " 5px ", top: "5", left: 5 } });
  same("div", { style: { background: "url(\"a b.png\") 0/cover, 'x'", content: "'\"<&>'" } });
  same("div", { style: { margin: 1, marginTop: 2, font: "12px serif", fontSize: 3, border: "1px solid", borderColor: "red" } });
  same("div", { style: { fontSize: { toString: () => "7px" } } });
});

test("the later of two spellings counts, after everything written before it", () => {
  assert.equal(ours("div", { style: { "background-color": "red", background: "blue", backgroundColor: "green" } }).style, "background:blue;background-color:green");
});

test("attributes", () => {
  const values = ["text", "", 0, 1, 2.5, true, false, null, undefined];
  const names = `id title lang dir role alt width height tabIndex data-x data-y aria-label aria-hidden hidden disabled multiple muted loop controls autoPlay playsInline
    contentEditable spellCheck draggable download capture cols rows size span rowSpan colSpan start htmlFor crossOrigin viewBox fillOpacity strokeWidth strokeLinecap stopColor
    clipPath clipRule preserveAspectRatio gradientTransform xlinkHref xmlLang vectorEffect textAnchor unknown madeUp inert open reversed`.split(/\s+/);
  for (const name of names) for (const value of values) same("section", { [name]: value });
  for (const props of [{ checked: true }, { defaultChecked: true }, { checked: false, defaultChecked: true }, { value: "a" }, { defaultValue: "b" }, { value: 1, defaultValue: 2 }]) same("input", { type: "checkbox", ...props });
  same("p", { className: "a  b", id: "x", onClick: () => {}, children: "text" });
  for (const className of ["", null, undefined, false, 5]) same("p", { className });
  same("img", { src: "", alt: "x" });
  same("a", { href: "" });
  same("p", { title: () => 1, "data-f": () => 1, "bad name": "x", 'x"y': "z" });
});

test("the attributes that pkg/scene compares with Chromium are written as React writes them", () => {
  const rows = readFileSync(new URL("../../../pkg/scene/testdata/attributes.tsv", import.meta.url), "utf8").trimEnd().split("\n").slice(1).map((line) => line.split("\t"));
  assert.equal(rows.length, 69);
  for (const [tag, prop, attribute, value] of rows) {
    const props = { [prop!]: value === "" ? true : value };
    // React leaves out `nowrap` with true, because it does not know that name.
    if (prop === "nowrap") props[prop] = "";
    same(tag!, props);
    // A page makes small letters of the name, and pkg/scene does the same.
    assert.deepEqual(ours(tag!, props).attributes.map(([name, text]) => [name.toLowerCase(), text]), [[attribute, value]]);
  }
});

test("what is reported instead of written", () => {
  const found = (props: Record<string, unknown>) => contentOf("div", props, { file: "a.tsx", line: 2, column: 3 }).problems.map(({ code, severity, feature, source }) => [code, severity, feature, source?.line]);
  assert.deepEqual(found({ style: { width: NaN, opacity: Infinity } }), [["BV3011", "error", "width: NaN", 2], ["BV3011", "error", "opacity: Infinity", 2]]);
  assert.deepEqual(found({ style: { color: "red !important" } }), [["BV3011", "warning", "color: red !important", 2]]);
  assert.deepEqual(found({ onLoad: () => {} }), [["BV3005", "error", "onLoad", 2]]);
  assert.deepEqual(found({ dangerouslySetInnerHTML: { __html: "<b>" } }), [["BV3012", "error", "dangerouslySetInnerHTML", 2]]);
  assert.throws(() => contentOf("div", { style: "color: red" }, null), /object/);
});

test("what an element had before never changes what it gets", () => {
  let turn = 0;
  const counting = { toString: () => `${++turn % 2}px` };
  const changed: Record<string, unknown> = { left: 1 };
  const styles: (() => unknown)[] = [
    () => ({ left: 1, color: "red" }), () => ({ left: 2, color: "red" }), () => ({ left: "2px", color: "red" }), () => ({ left: 2, color: "blue" }), () => ({ left: 2 }), () => ({ left: 2, color: "blue", top: 3 }),
    () => ({ color: "red", left: 1 }), () => ({ left: 0, color: "red" }), () => ({ left: -0, color: "red" }), () => ({ left: NaN, color: "red" }), () => ({ left: 1, color: "red !important" }),
    () => ({ left: null, color: "red" }), () => ({ left: 1, color: " " }), () => ({ "background-color": "red", backgroundColor: "blue" }), () => ({ backgroundColor: "blue", "background-color": "red" }),
    () => ({ left: 1, color: "url(#_bv-r_1_)" }), () => ({ left: 1, color: "url(#_bv-r_2_)" }), () => ({ left: 7, color: "url(#_bv-r_2_)" }), () => null, () => undefined, () => ({}), () => ({ left: counting }), () => ((changed["left"] = turn), changed), () => ((changed["left"] = "x"), changed),
  ];
  const others = [{}, { className: "a" }, { className: "_bv-r_1_" }, { title: "a", onLoad: () => {} }, { title: "_bv-r_1_" }, { id: "b" }];
  let last: Content | null = null;
  const rest = ({ className, style, attributes, problems }: Content) => ({ className, style, attributes: [...attributes], problems });
  // Every style after every other one.
  const order = styles.flatMap((before) => styles.flatMap((after) => [before, after]));
  for (const [i, style] of order.entries()) {
    const props = { ...others[(i * 7 + Math.floor(i / 6)) % 6], style: style() };
    turn = 0;
    const fresh = contentOf("p", props, null);
    turn = 0;
    const before: string = last === null ? "" : JSON.stringify(rest(last));
    const next: Content = contentOf("p", props, null, last);
    assert.deepEqual(rest(next), rest(fresh), JSON.stringify(props));
    if (last !== null) assert.equal(JSON.stringify(rest(last)), before, "the content before it stays as it was");
    if ([next.className, ...next.style.values, ...next.attributes.values()].some(hasId)) assert.ok(next.mayHaveId);
    last = next;
  }
  const failing = { left: 5, color: { toString: () => assert.fail("no text") } };
  const first = contentOf("p", { style: { left: 1, color: "red" } }, null);
  assert.throws(() => contentOf("p", { style: failing }, null, first), /no text/);
  assert.deepEqual(contentOf("p", { style: { left: 5, color: "red" } }, null, first).style, { names: ["left", "color"], values: ["5px", "red"] }, "also after a value that cannot be read");
});
