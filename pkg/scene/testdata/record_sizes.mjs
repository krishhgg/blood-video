// Records what a script gets when it asks elements for their sizes, for size_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_sizes.mjs 1 150 > pkg/scene/testdata/sizes.txt
//   node pkg/scene/testdata/record_sizes.mjs 1 150 visible > pkg/scene/testdata/visible.txt
//   node pkg/scene/testdata/record_sizes.mjs 1 150 scroll > pkg/scene/testdata/scroll.txt
//   node pkg/scene/testdata/record_sizes.mjs again pkg/scene/testdata/scroll-more.txt scroll > new.txt
//   node pkg/scene/testdata/record_sizes.mjs again pkg/scene/testdata/sizes.txt > new.txt
//
// scroll-new.txt is seed 3 with "scroll", without the chosen layouts at the start, which scroll.txt has. scroll-more.txt has layouts written by
// hand for what the others leave out, and two of seed 2.
// scroll-ends.txt has layouts whose contents end in a way that an earlier version of our rules did not know.
// The arguments are the seed and the number of layouts. The last one records the layouts of a file again.
// With "visible" or "scroll", more boxes clip, and there is one group more, see below.
//
// Each layout takes two lines: the HTML, and for every element, in order, five groups with a | between them:
//   x,y,width,height of getBoundingClientRect()
//   offsetLeft,offsetTop,offsetWidth,offsetHeight, and which element is the offsetParent (- for one outside)
//   clientLeft,clientTop,clientWidth,clientHeight
//   x,y,width,height of the contentRect of a ResizeObserver
//   width,height of its borderBoxSize
//   x,y,width,height of the intersectionRect of an IntersectionObserver, or - if it does not intersect. The page is so
//     much larger for it that only the boxes around an element cut it.
//   scrollWidth,scrollHeight. With "scroll" there is one more line for each layout, with clientWidth,clientHeight,scrollWidth,scrollHeight of
//     the page, and the first layouts are chosen ones.
// Numbers are written as JavaScript does, so that no digit is lost.
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

let state = Number(process.argv[2] ?? 1) >>> 0;
const next = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const withVisible = process.argv.includes("visible");
const withScroll = process.argv.includes("scroll");
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (chance) => next() < chance;

const size = () => pick(["40px", "77.7px", "120.5px", "33.3%", "50%", "100%", "61.49px", "18.51px", "auto"]);
const small = () => pick(["0", "3px", "5.5px", "11.3px", "4%"]);
const place = () => pick(["0", "10px", "-6.6px", "15%", "20.5px", "0.49px"]);
const angle = () => pick(["90deg", "30deg", "-45deg", "180deg", "7.3deg", "0.5turn", "1rad"]);
const step = () =>
  pick([
    () => `translate(${pick(["10px", "-7.3px", "50%", "-50%"])}, ${pick(["0px", "4.25px", "25%"])})`,
    () => `translateX(${pick(["12px", "33.3%", "0.4px"])})`,
    () => `translateY(${pick(["-20px", "12.5%", "7.77px"])})`,
    () => `scale(${pick(["0.5", "2", "1.1", "0", "-1", "0.333"])})`,
    () => `scale(${pick(["0.5", "1.5"])}, ${pick(["1", "0.7"])})`,
    () => `rotate(${angle()})`,
    () => `skewX(${pick(["10deg", "-20deg"])})`,
    () => `matrix(1, 0.2, -0.3, 1.1, 5, 6)`,
  ])();

function style(depth) {
  const out = [];
  const add = (chance, name, value) => some(chance) && out.push(`${name}: ${value()}`);
  add(0.6, "width", size);
  add(0.4, "height", size);
  add(0.3, "padding", () => `${small()} ${small()}`);
  add(0.3, "margin", () => `${small()} ${small()}`);
  add(0.3, "border", () => `${pick(["1px", "2.6px", "5px"])} solid #000`);
  add(0.2, "border-left", () => `${pick(["1px", "7px"])} solid #000`);
  add(withVisible ? 0.45 : withScroll ? 0.25 : 0.1, "overflow", () => "hidden");
  if (withVisible) add(0.15, "border-radius", () => pick(["10px", "50%"]));
  add(0.2, "box-sizing", () => "content-box");
  if (some(0.35)) {
    const position = pick(["relative", "absolute"]);
    out.push(`position: ${position}`);
    if (position === "absolute" || some(0.7)) out.push(`left: ${place()}`, `top: ${place()}`);
  }
  if (some(0.3)) {
    out.push(`transform: ${Array.from({ length: pick([1, 1, 2, 3]) }, step).join(" ")}`);
    add(0.4, "transform-origin", () => pick(["0 0", "100% 0", "10px 20%", "center", "right bottom"]));
  }
  if (some(0.3)) {
    out.push("display: flex", `flex-direction: ${pick(["row", "column"])}`);
    add(0.4, "gap", () => "5.5px");
    add(0.4, "align-items", () => pick(["center", "flex-end"]));
  } else if (depth > 0) add(0.05, "display", () => "none");
  return out.join("; ");
}

const text = () => pick(["word", "Ada", "some more words", "a b c d e f", "To"]);
// What can stand in an inline element besides text. The last one makes it an element with blocks in it.
const among = () =>
  pick([
    () => `<div style="position: absolute; left: ${place()}; top: ${place()}; width: 20px; height: 10px"></div>`,
    () => ` <span style="display: inline-block; width: ${pick(["20px", "50%"])}; padding: 0 3px"><span>${text()}</span></span>`,
    () => `<br /><span>${text()}</span>`,
    () => `<img src="lantern.png" style="width: 18.51px; transform: rotate(90deg)" />`,
    () => `<div style="height: 5px"></div>`,
  ])();
const inline = (depth) => {
  const out = [];
  add: for (let n = pick([1, 2, 3]); n > 0; n--) {
    if (depth > 2 || some(0.4)) {
      out.push(text());
      continue add;
    }
    if (some(0.12)) {
      out.push(pick(["<br />", `<img src="lantern.png" style="width: ${pick(["10px", "33.3px"])}${pick(["", "; border: 2.6px solid #000", "; position: relative; top: 2px"])}" />`]));
      continue add;
    }
    const own = [];
    if (some(0.3)) own.push(`padding: 0 ${pick(["3px", "6.5px"])}`);
    if (some(0.2)) own.push("border: 1px solid #000");
    if (some(0.25)) own.push("position: relative");
    if (some(0.15)) own.push("display: inline-block");
    if (some(0.1)) own.push("font-size: 24px");
    out.push(`<span${own.length > 0 ? ` style="${own.join("; ")}"` : ""}>${text()}${some(0.4) ? ` <span>${text()}</span>` : ""}${some(0.25) ? among() : ""}</span>`);
  }
  return out.join(" ");
};
function block(depth) {
  let inner = "";
  if (depth >= 3 || some(0.3)) inner = some(0.75) ? inline(0) : some(0.5) ? `<img src="lantern.png" style="display: block; width: ${pick(["40px", "33.3px"])}" />` : "";
  else for (let n = pick([1, 2, 2, 3]); n > 0; n--) inner += block(depth + 1);
  return `<div style="${style(depth)}">${inner}</div>`;
}

// Clips inside each other that often have nothing in common, or only an edge, with elements that reach far out of them.
const near = () => pick(["0", "10px", "-10px", "60px", "-60px", "100px", "0.49px", "-30.3px"]);
const turn = () => pick(["", "", "", "transform: translate(10px, -7.3px); ", "transform: scale(2); ", "transform: rotate(30deg); ", "transform: rotate(90deg); ", "transform: scale(0); "]);
function apart(depth) {
  const own = `${turn()}position: ${pick(["relative", "absolute"])}; left: ${near()}; top: ${near()}; width: ${pick(["40px", "100px", "0", "300px"])}; height: ${pick(["40px", "100px", "0", "200px"])}; ${some(0.75) ? "overflow: hidden; " : ""}${some(0.2) ? "border: 5px solid #000; " : ""}`;
  const far = `<div style="${turn()}position: absolute; left: -${pick(["10px", "300px"])}; top: -${pick(["10px", "300px"])}; width: 700px; height: ${pick(["5px", "700px"])}"></div>`;
  return `<div style="${own}">${depth < 3 ? apart(depth + 1) : ""}${some(0.6) || depth === 3 ? far : ""}</div>`;
}

// One question each: a box, and what is in it. The outer box is at 10.3px, 7.7px, so that a place between two pixels counts.
const box = (own, inner, outer = "") => `<div style="position: absolute; left: 10.3px; top: 7.7px; width: 200px; ${outer}"><div style="${own}">${inner}</div></div>`;
const child = (own) => `<div style="${own}"></div>`;
const chosen = () => {
  const out = [];
  const both = (own, inner, outer) => out.push(box(own, inner, outer), box(`${own}; overflow: hidden`, inner, outer));
  // Parts of a pixel: of the content, of the box and of its place.
  for (const width of ["60.2px", "60.5px", "60.8px", "30px"]) for (const left of ["0", "0.25px", "0.5px"]) both("width: 50.4px; height: 20.6px", child(`width: ${width}; height: ${width}; margin-left: ${left}`), `margin-left: ${left}`);
  // The padding at the end, a border and a margin.
  for (const own of ["", "display: flex", "display: flex; flex-direction: column"]) {
    both(`${own}; width: 60px; height: 40px; padding: 5px 7px 9px 11px; border: 3px solid #000`, child("width: 90px; height: 70px; flex-shrink: 0"));
    both(`${own}; width: 60px; height: 40px; padding: 5px 7px 9px 11px`, child("width: 42px; height: 26px; flex-shrink: 0; margin: 0 13px 17px 0"));
    both(`${own}; width: 60px; height: 40px; padding: 5px`, child("width: 60px; height: 40px; flex-shrink: 0; margin: 0 -8px -6px 0"));
  }
  both("width: 40px; height: 20px; padding: 6px", "Wordwordword");
  both("width: 40px; height: 20px", `<span style="padding: 0 9px; border: 2px solid #000">Wordword</span>`);
  both("width: 40px; height: 12px; line-height: 8px", "word");
  both("width: 40px; height: 12px; line-height: 8px", `<span style="font-size: 40px">w</span>`);
  both("width: 40px; height: 20px", `<img src="lantern.png" style="width: 77.7px" />`);
  // To the left and up nothing counts.
  both("width: 40px; height: 20px", child("width: 90px; height: 70px; margin-left: -60px; margin-top: -30px"));
  both("width: 40px; height: 20px; position: relative", child("position: absolute; left: -30px; top: -30px; width: 20px; height: 20px"));
  // An absolute box counts where it is held, and in the boxes around that.
  both("width: 40px; height: 20px; position: relative", child("position: absolute; left: 30px; top: 15px; width: 33.3px; height: 20px"));
  both("width: 40px; height: 20px", child("position: absolute; left: 30px; top: 15px; width: 133.3px; height: 20px"));
  both("width: 40px; height: 20px", `<div style="position: relative; width: 10px; height: 10px">${child("position: absolute; left: 30px; top: 15px; width: 33.3px; height: 20px")}</div>`);
  both("width: 40px; height: 20px; padding: 5px; position: relative", child("position: absolute; left: 100%; top: 100%; width: 0; height: 0"));
  // Moved, turned, clipped.
  both("width: 40px; height: 20px", child("position: relative; left: 25.5px; top: 9.3px; width: 30px; height: 15px"));
  for (const how of ["translate(25.4px, 9.6px)", "scale(2)", "rotate(30deg)", "translate(-50px, -50px)", "scale(0)", "translate(100px, 0) scale(0)"]) both("width: 40px; height: 20px", child(`width: 30px; height: 15px; transform: ${how}`));
  both("width: 40px; height: 20px; transform: scale(2)", child("width: 60px; height: 30px"));
  both("width: 40px; height: 20px", `<div style="width: 30px; height: 10px; overflow: hidden">${child("width: 90px; height: 70px")}</div>`);
  both("width: 40px; height: 20px", `<div style="width: 30px; height: 10px; transform: translate(5px, 5px)">${child("width: 90px; height: 70px")}</div>`);
  // Boxes without a size, and hidden ones.
  both("width: 40px; height: 20px", child("width: 0; height: 90px") + child("width: 90px; height: 0"));
  both("width: 40px; height: 20px", child("width: 90px; height: 90px; display: none"));
  // Content larger than the page, to the right, down, to the left, and behind a clip.
  for (const place of ["left: 600px; top: 340px", "left: -90px; top: -90px"]) for (const clip of ["", "overflow: hidden; "]) out.push(`<div style="position: relative; ${clip}width: 640px; height: 360px"><div style="position: absolute; ${place}; width: 100.4px; height: 100.6px"></div></div>`);
  return out.map((inner) => inner.startsWith('<div style="position: relative; ') ? inner : `<div style="position: relative; width: 640px; height: 360px; font-family: 'PT Serif'; font-size: 20px; line-height: 24px">${inner}</div>`);
};

const layouts = [];
if (process.argv[2] === "again") layouts.push(...readFileSync(process.argv[3], "utf8").split("\n").filter((line) => line.startsWith("<")));
else {
  // An absolute box in an inline element does not leave the clip around that element.
  if (withVisible) layouts.push(`<div style="position: relative; width: 640px; height: 360px; font-family: 'PT Serif'; font-size: 13.3px; line-height: 20.5px"><div style="overflow: hidden"><span style="border: 1px solid #000; position: relative">word<div style="position: absolute; left: 20.5px; top: 10px; width: 20px; height: 10px"></div></span></div></div>`);
  if (withScroll) layouts.push(...chosen());
  for (let n = Number(process.argv[3] ?? 400); n > 0; n--)
    layouts.push(`<div style="position: relative; width: 640px; height: 360px; font-family: 'PT Serif'; font-size: ${pick(["16px", "20px", "13.3px"])}; line-height: ${pick(["1.3", "24px", "20.5px"])}">${withVisible && some(0.3) ? apart(0) : block(0)}</div>`);
}

const browser = await launch();
const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
const page = await context.newPage();
await page.goto(pathToFileURL(`${REPO}/fixtures/layout/block-flow.html`).href);
await page.evaluate(() => document.fonts.ready);
for (const html of layouts) {
  const sizes = await page.evaluate(async ([html, withVisible, withScroll]) => {
    document.body.innerHTML = html;
    const tags = (text) => text.match(/<\/?[a-z]\w*/g)?.join() ?? "";
    if (tags(document.body.innerHTML) !== tags(html)) throw new Error(`The HTML parser changes ${html}`);
    await Promise.all([...document.images].map((i) => i.decode()));
    await Promise.all(["400 16px 'PT Serif'"].map((f) => document.fonts.load(f)));
    const all = [...document.body.querySelectorAll("*")];
    const seen = new Map();
    await new Promise((done) => {
      const observer = new ResizeObserver((entries) => {
        for (const e of entries) seen.set(e.target, e);
        done();
      });
      for (const e of all) observer.observe(e);
      setTimeout(done, 500);
    });
    const visible = new Map();
    if (withVisible)
      await new Promise((done) => {
        const observer = new IntersectionObserver(
          (entries) => {
            for (const e of entries) visible.set(e.target, e);
            if (visible.size === all.length) done(observer.disconnect());
          },
          { rootMargin: "100000px" },
        );
        for (const e of all) observer.observe(e);
      });
    const numbers = (r) => [r.x, r.y, r.width, r.height].join(",");
    return all
      .map((e) => {
        const entry = seen.get(e);
        const parent = all.indexOf(e.offsetParent);
        return [
          numbers(e.getBoundingClientRect()),
          [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight, parent < 0 ? "-" : parent].join(","),
          [e.clientLeft, e.clientTop, e.clientWidth, e.clientHeight].join(","),
          entry ? numbers(entry.contentRect) : "-",
          entry ? [entry.borderBoxSize[0].inlineSize, entry.borderBoxSize[0].blockSize].join(",") : "-",
          ...(withVisible ? [visible.get(e).isIntersecting ? numbers(visible.get(e).intersectionRect) : "-"] : []),
          ...(withScroll ? [[e.scrollWidth, e.scrollHeight].join(",")] : []),
        ].join("|");
      })
      .join(" ");
  }, [html, withVisible, withScroll]);
  const root = withScroll ? await page.evaluate(() => ["clientWidth", "clientHeight", "scrollWidth", "scrollHeight"].map((name) => document.documentElement[name]).join(",")) : null;
  console.log(`${html}\n${sizes}${root === null ? "" : `\n${root}`}`);
}
await browser.close();
