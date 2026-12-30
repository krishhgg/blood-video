// Records the size that Chromium gives an <img> with an SVG file, for svg_file_tests.blood: the attributes and the `viewBox` of the
// file and the style of the <img> in all combinations, in fifteen kinds of box. And which files with a mistake it loads at all.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/capture_svg_file_sizes.mjs > pkg/scene/testdata/svg-file-sizes.txt
//
// First the files: a number and the attributes of the <svg>. Then two lines for each layout, as in capture_svg_sizes.mjs. `all` as
// argument gives every combination, and not one of thirty. The counts and the files with mistakes go to the other output.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const around = [
  "width: 300px; height: 200px", "width: 300px", "display: flex; width: 300px; height: 200px", "display: flex; flex-direction: column; width: 300px; height: 200px",
  "display: flex; align-items: center; justify-content: center; width: 300px; height: 200px", "position: absolute; left: 10px; top: 5px", "position: relative; width: 300px; height: 200px",
  "width: 420px", "display: flex; width: 420px", "display: flex; align-items: center; width: 420px; height: 170px", "display: flex; flex-direction: column; width: 420px", "display: flex; flex-direction: column; align-items: center; width: 420px; height: 500px",
  "display: flex; position: absolute; left: 10px; top: 5px", "display: flex; flex-direction: column; position: absolute; left: 10px; top: 5px", "position: relative; width: 420px; height: 170px",
];
const own = ["", 'width="100" height="40"', 'width="100"', 'height="40"', 'width="100%" height="100%"', 'width="24.5" height="10.3"', 'width="33.3"'];
const files = own.flatMap((a) => ["", 'viewBox="0 0 90 60"'].map((view) => [a, view].filter(Boolean).join(" ")));
const sides = ["", "auto", "120px", "50%"];
const limits = ["", "max-width: 80px", "min-height: 90px", "max-width: 100%", "margin: 3px 11px 2px 5px; padding: 4px 6px 1px 2px", "box-sizing: border-box; border: 2px solid red; padding: 5px", "flex: 1"];
const layouts = [];
for (const box of around) for (let file = 0; file < files.length; file++) for (const width of sides) for (const height of sides) for (const limit of limits) {
  const style = [box.startsWith("position: relative") ? "position: absolute" : "display: block", width && `width: ${width}`, height && `height: ${height}`, limit].filter(Boolean).join("; ");
  layouts.push({ box, file, style });
}

const NS = 'xmlns="http://www.w3.org/2000/svg"', SIZE = 'width="9" height="9"', XLINK = "http://www.w3.org/1999/xlink";
const wrap = (inside, more = "") => `<svg ${NS} ${SIZE}${more}>${inside}</svg>`;
const utf16 = (text) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
// What each file is about, and the file.
const mistakes = [
  ["nothing wrong", wrap("<g/>")], ["not closed", `<svg ${NS} ${SIZE}>`], ["closes another", wrap("</g>")], ["two roots", wrap("") + wrap("")], ["text behind", wrap("") + "a"], ["open inside", wrap("<rect>")],
  ["attribute twice", wrap("", ' a="1" a="2"')], ["no space between attributes", wrap("", ' a="1"b="2"')], ["no quotes", wrap("", " a=1")], ["no value", wrap("", " a")], ["< in a value", wrap("", ' a="<"')], ["&nbsp;", wrap("&nbsp;")],
  ["&#0;", wrap("&#0;")], ["&#xD800;", wrap("&#xD800;")], ["&#;", wrap("&#;")], ["&#1114112;", wrap("&#1114112;")], ["]]> in text", wrap("]]>")], ["byte 1", wrap("\u0001")], ["-- in a comment", wrap("<!-- a -- b -->")], ["--->", wrap("<!-- a --->")], ["open comment", wrap("<!-- a")],
  ["open CDATA", wrap("<![CDATA[a")], ["space before <?xml", ` <?xml version="1.0"?>${wrap("")}`], ["<?xml without version", `<?xml encoding="utf-8"?>${wrap("")}`], ["<?xml version 1.1", `<?xml version="1.1"?>${wrap("")}`], ["<?xml version 2", `<?xml version="2"?>${wrap("")}`], ["<?xml standalone=maybe", `<?xml version="1.0" standalone="maybe"?>${wrap("")}`],
  ["unknown prefix of an element", wrap("<a:g/>")], ["unknown prefix of an attribute", wrap("", ' a:b="1"')], ["prefix for nothing", wrap("", ' xmlns:a=""')], ["one attribute with two prefixes", wrap("", ` xmlns:a="${XLINK}" xmlns:b="${XLINK}" a:href="1" b:href="2"`)], ["a name with two colons", wrap("<a:b:c/>")], ["a name that ends with a colon", wrap("<g:/>")],
  ["no xmlns", `<svg ${SIZE}/>`], ["html", '<html xmlns="http://www.w3.org/1999/xhtml"/>'], ["<g> outside", `<g ${NS}/>`], ["own entity", `<!DOCTYPE svg [<!ENTITY a "9">]><svg ${NS} width="&a;" height="9"/>`], ["empty subset", `<!DOCTYPE svg []>${wrap("")}`], ["DOCTYPE behind", wrap("") + "<!DOCTYPE svg>"], ["two DOCTYPE", `<!DOCTYPE svg><!DOCTYPE svg>${wrap("")}`], ["DOCTYPE without name", `<!DOCTYPE>${wrap("")}`], ["DOCTYPE of another name", `<!DOCTYPE html>${wrap("")}`],
  ["latin1", Buffer.from(`<?xml version="1.0" encoding="iso-8859-1"?>${wrap("<title>é</title>")}`, "latin1")], ["unknown encoding", `<?xml version="1.0" encoding="none"?>${wrap("")}`], ["utf-16", utf16(wrap(""))], ["not UTF-8", Buffer.from(wrap("<title>é</title>"), "latin1")], ["byte order mark", "\ufeff" + wrap("")],
  ["name é", wrap("<é/>")], ["name 漢", wrap("<漢/>")], ["name ×", wrap("<×/>")], ["name a×", wrap("<a×/>")], ["name ·", wrap("<·/>")], ["name a·", wrap("<a·/>")], ["name U+2028", wrap("<a\u2028/>")], ["name 1a", wrap("<1a/>")], ["name -a", wrap("<-a/>")],
  ["U+FFFE", wrap("\ufffe")], ["U+85", wrap("\u0085")], ["tab in a value", wrap("", ' a="\t"')], ["<?XML ?>", wrap("<?XML ?>")], ["<?a?>", wrap("<?a?>")], ["<?a+?>", wrap("<?a+?>")], ["< g>", wrap("< g/>")], ["</ g>", wrap("<g></ g>")], ["<g / >", wrap("<g / >")], ["CDATA outside", wrap("") + "<![CDATA[a]]>"], ["&#65; outside", wrap("") + "&#65;"], ["empty", ""], ["zeros behind", wrap("") + "\0\0"],
];
const address = (bytes) => `data:image/svg+xml;base64,${Buffer.from(bytes).toString("base64")}`;

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
await page.setContent("<!doctype html><style>body { margin: 0 }</style><body></body>");
const recorded = await page.evaluate(async ({ layouts, files, urls }) => {
  const measure = async (picture, { box, style }) => {
    document.body.innerHTML = `<div style="position: relative; width: 640px; height: 360px"><div style="${box}">${picture(style)}<div style="width: 9px; height: 9px"></div></div></div>`;
    await Promise.all([...document.images].map((i) => i.decode()));
    return [...document.body.querySelectorAll("*")].map((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map((v) => v * 64).join(","); }).join(" ");
  };
  const out = [];
  for (const l of layouts) out.push([await measure((s) => `<img src="${urls[l.file]}" style="${s}">`, l), await measure((s) => `<svg ${files[l.file]} style="${s}"></svg>`, l)]);
  return out;
}, { layouts, files, urls: files.map((a) => address(`<svg ${NS} ${a}></svg>`)) });
const loads = await page.evaluate((list) => Promise.all(list.map(async ([name, src]) => { const i = new Image(); i.src = src; const loaded = await i.decode().then(() => true, () => false); return `${name}: ${loaded ? `loads, ${i.naturalWidth}x${i.naturalHeight}` : "does not load"}`; })), mistakes.map(([name, bytes]) => [name, address(bytes)]));
await browser.close();

files.forEach((a, i) => console.log(`${i} ${a}`));
layouts.forEach(({ box, file, style }, i) => {
  // Chosen by a fixed sequence, so that the choice does not follow the order of the lists.
  if (process.argv[2] !== "all" && ((Math.imul(i, 0x9e3779b1) ^ 0x5bd1e995) >>> 0) % 1009 % 30 !== 0) return;
  console.log(`<div style="position: relative; width: 640px; height: 360px"><div style="${box}"><img src="${file}" style="${style}"><div style="width: 9px; height: 9px"></div></div></div>`);
  console.log(recorded[i][0]);
});
// On a page, `width` and `height` of an <svg> count as declarations too, so many of these differ.
for (let file = 0; file < files.length; file++) {
  const own = layouts.flatMap((l, i) => (l.file === file ? [recorded[i]] : []));
  console.error(`${file} ${files[file] || "nothing"}: ${own.length} layouts, ${own.filter(([a, b]) => a !== b).length} other than the inline <svg>`);
}
console.error(loads.join("\n"));
