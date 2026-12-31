// Records to which sides a box with `overflow: auto` scrolls in Chromium, for scrolling_tests.blood: in blocks and in every
// kind of flex box, with contents moved by `position: relative`, with letters that are higher than their line, with negative margins
// and with transforms in each other.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_scroll_sides.mjs > pkg/scene/testdata/scroll-sides.jsonl
//
// Each line has the HTML of a box and how far it scrolls to the left, right, top and bottom.
import { readFileSync } from "node:fs";
import { launch } from "../../../tools/reference/lib/browser.mjs";

const pages = [];
const add = (style, inside) => pages.push(`<div style="overflow: auto; width: 100px; height: 40px; ${style}">${inside}</div>`);
const part = (style, inside = "") => `<div style="flex-shrink: 0; ${style}">${inside}</div>`;
const moved = (move, size) => part(`position: relative; ${move}; ${size}`);

const kinds = [""];
for (const direction of ["row", "column", "row-reverse", "column-reverse"]) for (const wrap of ["nowrap", "wrap-reverse"]) kinds.push(`display: flex; flex-flow: ${direction} ${wrap}; `);
for (const kind of kinds) {
  for (const move of ["left: -30px", "left: 30px", "top: -30px", "top: 30px"]) {
    for (const size of ["width: 120px; height: 20px", "width: 20px; height: 60px", "width: 50px; height: 20px"]) add(kind, moved(move, size));
  }
  add(kind, moved("left: 80px", "width: 50px; height: 20px"));
  // What the margin and the padding add stays where the box was.
  add(kind, moved("left: -30px", "width: 80px; margin-right: 40px; height: 20px"));
  add(kind, moved("left: 20px", "width: 70px; margin-right: 20px; height: 20px"));
  add(`${kind}padding: 8px`, moved("left: -30px", "width: 95px; height: 20px"));
  add(kind, part("width: 90px; height: 20px", moved("left: -30px", "width: 120px; height: 10px")));
  for (const height of ["1", "0.8", "1.2"]) {
    for (const align of ["flex-start", "flex-end"]) {
      for (const justify of ["flex-start", "flex-end"]) {
        const style = `${kind}align-items: ${align}; justify-content: ${justify}; line-height: ${height}`;
        add(style, "frame");
        add(style, part("", "frame"));
      }
    }
  }
}

// Blocks: the lowest child with its lower margin counts, also if the next one is pulled up over it.
const block = (style, inside = "") => `<div style="${style}">${inside}</div>`;
for (const style of ["", "padding: 5px; ", "height: auto; padding: 5px; ", "height: auto; "]) {
  for (const inside of [
    block("height: 34px") + block("margin-top: -3px"), block("height: 34px; margin-bottom: -4px"), block("height: 38px") + block("height: 5px; margin-top: -9px"), block("height: 30px; margin-bottom: 12px") + block("height: 4px; margin-top: -20px"),
    block("", block("height: 38px") + block("height: 5px; margin-top: -9px")), block("", block("height: 30px; margin-bottom: 12px")) + block("height: 4px; margin-top: -20px"), block("margin-bottom: -6px", block("height: 30px; margin-bottom: 12px")),
    block("margin-bottom: 7px", block("height: 38px; margin-bottom: -12px")), block("height: 20px") + block("margin: 22px 0 8px"), block("height: 20px; margin-bottom: 9px") + block("margin: 4px 0 16px"), block("margin-top: 42px; margin-bottom: -4px"), block("margin-top: -12px; margin-bottom: 4px"),
    block("height: 34px; margin-bottom: 7px") + block("margin-top: -3px"), block("height: 38px; position: relative; top: 4px"), block("height: 45px; transform: scaleY(0.5)"),
    // One with nothing but margins.
    ...["-4px 0 8px", "0 0 8px", "5px 0 8px", "12px 0 -6px", "-4px 0 2px"].flatMap((margin) => [block("height: 38px") + block(`margin: ${margin}`), block("height: 38px") + block(`margin: ${margin}`) + block("height: 1px; margin-top: -30px")]),
    block("height: 38px") + block("margin: 0 0 -5px") + block("margin: 8px 0 0"), block("height: 38px; margin-bottom: -5px") + block("margin: 0 0 9px"),
    // Empty boxes count only as children of the box itself, by their margins.
    block("width: 0; height: 0; margin-left: 104px"), block("width: 0; height: 9px; margin-left: 114px"), block("width: 0; height: 9px; position: absolute; margin-left: 104px"), block("width: 20px; height: 20px", block("width: 0; height: 9px; margin-left: 114px")), block("width: 20px; height: 20px", block("width: 9px; height: 0; margin-left: 114px")),
    // One without a height is a line, and it counts after a turn.
    block("height: 30px") + block("height: 0; transform: rotate(20deg)"), block("height: 30px") + block("height: 0; transform: rotate(0deg) scaleX(1.2)"), block("height: 30px", block("height: 0; transform: rotate(20deg)")),
    // A transform in another one takes the rectangle around everything.
    block("width: 20px; height: 10px; transform: rotate(45deg)", block("width: 60px; height: 10px; transform: rotate(-45deg)")), block("width: 60px; height: 20px; transform: rotate(20deg)", block("width: 85px; height: 9px; transform: rotate(20deg)")),
    block("width: 60px; height: 20px; transform: rotate(-20deg)", block("width: 9px; height: 9px; margin-left: 80px") + block("width: 9px; height: 25px")), block("width: 50px; height: 20px; transform: rotate(10deg)", "frame of Video"), block("width: 50px; height: 12px; overflow: hidden; transform: rotate(10deg)", "frame of Video"),
    // An element without a height or a width counts as soon as something in it is not empty, but not if only what is cut off is.
    ...["frame", block("width: 9px; height: 9px"), "", block("width: 9px; height: 0"), block("width: 0; height: 0; overflow: hidden", "frame"), block("width: 9px; height: 9px; transform: translateX(3px)"), block("width: 9px; height: 0; transform: rotate(20deg)")].flatMap((inner) => [
      block("width: 20px; height: 20px", block("width: 120px; height: 0", inner)), block("width: 20px; height: 20px", block("width: 0; height: 9px; margin-left: 114px", inner)), block("width: 20px; height: 20px", block("width: 120px; height: 0; overflow: hidden", inner)),
      block("width: 20px; height: 0; transform: rotate(20deg)", block("width: 120px; height: 0; margin-top: 9px", inner)), block("width: 20px; height: 20px", block("width: 20px; height: 0; transform: rotate(-10deg)", block("width: 120px; height: 0; margin-left: 4px", inner))),
    ]),
  ]) add(style, inside);
}

// The one box of a random set where the width of a part without a height was missed: 105.5 px wide, with letters, in a turned one.
add("width: 59px; height: 100px; position: relative; line-height: 1.5; white-space: nowrap", `<div style="background-color: rgb(233, 244, 216); flex-shrink: 0; margin-top: -2px; position: relative; top: 29px; transform: rotate(20deg); display: flex"><div style="background-color: rgb(155, 48, 190); flex-shrink: 0; width: 105.5px; height: 50%; margin: 2.5px 1px; position: absolute; right: -7px; top: 15.5px">gy of frame one</div><div style="background-color: rgb(14, 160, 10); flex-shrink: 0; width: 50%; height: 100%; transform: translateX(-50%)"></div></div><div style="background-color: rgb(199, 62, 155); flex-shrink: 0; width: 13px; height: 50%; margin-top: -0px; padding: 0px"><div style="background-color: rgb(239, 28, 172); flex-shrink: 0; display: flex">frame</div><div style="background-color: rgb(154, 62, 249); flex-shrink: 0; position: relative; top: -24.5px">one</div></div><div style="background-color: rgb(63, 14, 39); flex-shrink: 0; height: 100%; margin-top: -5px"></div>`);

// Lines with images, blocks, inline blocks, absolute and fixed boxes, and elements with sides or moved by `position: relative`. By chance, with
// a fixed seed, or with the one that is given. Then only these are recorded.
let state = Number(process.argv[2] ?? "20270101");
const below = (n) => {
  state = Number((BigInt(state) * 48271n) % 2147483647n);
  return state % n;
};
const pick = (list) => list[below(list.length)];
const maybe = (n, text) => (below(n) === 0 ? text() : "");
const styled = (tag, own, inside) => `<${tag} style="${own.filter((s) => s !== "").join("; ")}">${inside}</${tag}>`;
const words = () => Array.from({ length: 1 + below(3) }, () => pick(["one", "frame", "of", "Video", "gy"])).join(pick([" ", " ", "  "]));
const move = () => `position: relative; ${pick(["left", "top", "right", "bottom"])}: ${pick(["", "-"])}${below(30)}px`;
const away = () => `${pick(["left", "right"])}: ${pick(["", "-"])}${below(30)}px; ${pick(["top", "bottom"])}: ${pick(["", "-"])}${below(20)}px`;
const inLine = (depth) => {
  const kind = below(depth === 0 ? 5 : 9);
  if (kind < 2) return words();
  if (kind === 2) return `<img src="lantern.png" style="${[`width: ${below(110)}px`, `height: ${below(40)}px`, maybe(3, () => `margin: ${below(9)}px ${below(9)}px`), maybe(4, move), maybe(4, () => `vertical-align: ${pick(["top", "middle", "bottom", "-5px"])}`)].filter((s) => s !== "").join("; ")}">`;
  if (kind === 3) return styled("span", ["display: inline-block", maybe(2, () => `width: ${below(110)}px`), maybe(2, () => `height: ${below(40)}px`), maybe(3, () => `margin: ${pick(["", "-"])}${below(9)}px ${below(20)}px`), maybe(4, move), maybe(5, () => "transform: translate(6px, 4px)")], below(2) === 0 ? words() : "");
  if (kind === 4) return styled("span", [`position: ${pick(["absolute", "fixed"])}`, away(), `width: ${below(110)}px`, `height: ${below(40)}px`], below(3) === 0 ? words() : "");
  if (kind === 5) return styled("div", [maybe(2, () => `width: ${below(120)}px`), maybe(2, () => `height: ${below(30)}px`), maybe(3, () => `margin: ${below(9)}px ${below(20)}px`), maybe(4, move)], below(2) === 0 ? words() : "");
  return styled("span", [maybe(2, () => `padding: ${below(9)}px ${below(20)}px`), maybe(3, () => `margin: 0 ${pick(["", "-"])}${below(20)}px`), maybe(3, () => `border: ${1 + below(4)}px solid`), maybe(3, move), maybe(5, () => `line-height: ${pick(["1", "0.8", "2"])}`), maybe(6, () => `font-size: ${8 + below(16)}px`)], line(depth - 1));
};
const line = (depth) => Array.from({ length: 1 + below(3) }, () => inLine(depth)).join(pick(["", " ", " "]));
if (process.argv[2]) pages.length = 0;
for (let i = 0; i < Number(process.argv[3] ?? 500); i++) {
  add([`width: ${60 + below(100)}px`, `height: ${30 + below(60)}px`, maybe(2, () => `padding: ${below(12)}px`), maybe(3, () => `text-align: ${pick(["center", "right"])}`), maybe(4, () => `white-space: ${pick(["nowrap", "pre", "pre-wrap"])}`), maybe(4, () => `line-height: ${pick(["1", "0.8", "1.5"])}`), maybe(3, () => "position: relative"), maybe(6, () => "text-indent: 20px")].filter((s) => s !== "").join("; "), below(4) === 0 ? styled("div", [maybe(2, () => `margin: ${below(9)}px`), maybe(3, move)], line(2)) : line(2));
}

const lantern = `data:image/png;base64,${readFileSync(new URL("../../../fixtures/layout/lantern.png", import.meta.url)).toString("base64")}`;
const font = readFileSync(new URL("../../../fixtures/fonts/poppins/Poppins-Regular.ttf", import.meta.url)).toString("base64");
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 240, height: 160 } });
const lines = [];
for (const html of new Set(pages)) {
  await page.setContent(`<!doctype html><html lang="en"><style>@font-face { font-family: Poppins; src: url(data:font/ttf;base64,${font}) } body { margin: 0; font: 12px Poppins }</style><body>${html.replaceAll("lantern.png", lantern)}</body></html>`);
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((e) => e.decode())]));
  const sides = await page.evaluate(() => {
    const e = document.body.firstElementChild;
    // Nothing of an empty box shows.
    if (e.clientHeight === 0) return null;
    return [["scrollLeft", -1000], ["scrollLeft", 1000], ["scrollTop", -1000], ["scrollTop", 1000]].map(([name, to]) => {
      e[name] = to;
      const reached = Math.abs(e[name]);
      e[name] = 0;
      return reached;
    });
  });
  if (sides) lines.push(JSON.stringify({ html, sides }));
}
console.log(lines.join("\n"));
await browser.close();
