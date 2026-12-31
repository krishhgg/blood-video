// Makes random layouts with absolute boxes among text whose place depends on that text, one per line:
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/make_places.mjs 21 600 > layouts.txt
//   node pkg/scene/testdata/record_text.mjs again layouts.txt > places-in-text.txt
//
// It takes the seed and the number of layouts. Every third one has several boxes between a block and a text, with
// and without white space between them, and every third one ends with kept spaces that may have no room.
let state = Number(process.argv[2]) >>> 0;
const next = () => { state = (state + 0x6d2b79f5) >>> 0; let t = Math.imul(state ^ (state >>> 15), state | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (chance) => next() < chance;
const times = (n, make) => Array.from({ length: n }, make).join("");
const words = ["the", "Ada", "WAVE", "long-awaited", "To", "11:45", "a", "well-known", "AV", "and/or", "end.", "it\u2019s", "unbreakablewords", "x", "P."];
const text = (n) => Array.from({ length: n }, () => pick(words)).join(" ");
const upTo = (n) => 1 + Math.floor(next() * n);
const el = (tag, style, inner) => `<${tag} style="${style.filter(Boolean).join("; ")}">${inner}</${tag}>`;
const HIDDEN = "position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; white-space: nowrap; border-width: 0";

function box() {
  const tag = pick(["span", "span", "div"]);
  if (some(0.25)) return el(tag, [HIDDEN], "Ada To");
  const style = ["position: absolute", pick(["width: 12px; height: 8px", "width: 12px; height: 8px", "", "", "", `width: ${pick(["50%", "100%", "max-content", "min-content"])}`])];
  if (some(0.2)) style.push(`margin: ${pick(["-3px", "4px 7px"])}`);
  if (some(0.15)) style.push("padding: 2px 5px");
  if (some(0.15)) style.push("white-space: nowrap");
  if (some(0.15)) style.push(`display: ${pick(["block", "inline-block", "flex", "inline"])}`);
  if (some(0.35)) style.push(pick(["left: 5px", "top: 3px", "right: 7px", "bottom: 2px", "left: 100%"]));
  return el(tag, style, pick(["", "x", "Ada To", "the well-known river", "WAVE end. a x P."]));
}
const small = () => el(pick(["span", "span", "span", "div"]), ["position: absolute", "width: 12px", "height: 8px", some(0.3) && pick(["left: 5px", "top: 3px", "left: 5px; top: 3px"])], "");

function content(depth, keeps) {
  const space = () => pick(keeps ? ["", " ", " ", "  ", "   "] : ["", " ", " "]);
  const parts = upTo(4), out = [];
  const places = Array.from({ length: depth ? pick([0, 1, 1, 2]) : pick([1, 1, 2]) }, () => Math.floor(next() * (parts + 1)));
  for (let i = 0; i <= parts; i++) {
    if (places.includes(i)) out.push(times(pick([1, 1, 1, 2]), box));
    if (i === parts) break;
    const kind = next();
    if (kind < 0.08) out.push("<br />");
    else if (kind < 0.3 && depth < 2) out.push(el("span", [pick(["", "position: relative", "position: relative; left: 5px; top: -3px", "position: relative; bottom: 4px", "background-color: #eeeeee", "font-size: 13px", "padding: 0 5px", "font-size: 1.4em", "margin-right: 6px"])], content(depth + 1, keeps)));
    else if (kind < 0.38) out.push(el("span", ["display: inline-block", pick(["width: 20px; height: 9px", "padding: 3px", "height: 40px; width: 5px"])], pick(["", "x"])));
    else out.push(space() + text(upTo(4)) + space());
  }
  return out.join("");
}

const block = () => pick(['<div style="height: 9px; margin: 4px 0">x</div>', '<div style="margin: 0 0 7px"></div>', '<p style="margin: 6px 0">x</p>']);
function afterBlock() {
  const gap = () => pick(["", "", " "]);
  const line = () => pick([() => text(3), () => ` ${text(2)}`, () => el("span", [pick(["", "padding: 0 5px", "position: relative; left: 4px"])], pick(["", small()]) + text(2)), () => "<br />x", () => '<span style="display: inline-block; width: 20px; height: 9px"></span>'])();
  const inner = pick(["", text(2), small() + text(1)]) + block() + gap() + times(upTo(4), () => small() + gap()) + pick([line, line, line, block])();
  return some(0.2) ? `<span>${inner}</span>` : inner;
}
function spacesAtEnd() {
  const inner = text(upTo(4)) + pick([" ", "  ", "     ", "          "]);
  return pick([() => inner + small(), () => el("span", [pick(["", "position: relative", "padding: 0 3px", "font-size: 1.3em"])], inner + small()), () => `<span>${inner}</span>${small()}`, () => inner + small() + small(), () => `${inner}<span>${small()}</span>`, () => `${inner}${small()}<br />${pick(["", "x"])}`])();
}
function mixed(keeps) {
  const inner = content(0, keeps), kind = next();
  if (kind < 0.12) return block() + inner;
  if (kind < 0.24) return inner + block();
  if (kind < 0.32) return inner + block() + box() + content(1, keeps);
  if (kind < 0.4) return `${block()}${box()}<div>${inner}</div>`;
  return inner;
}

for (let i = 0; i < Number(process.argv[3]); i++) {
  const keeps = i % 3 === 2 || (i % 3 === 0 && some(0.4));
  const style = [`font-family: ${pick(["'PT Serif'", "'Poppins'"])}`, `font-size: ${pick(["20px", "16px", "33.7px", "13.3px"])}`];
  if (i % 3 || some(0.75)) style.push(`width: ${pick(["60px", "100px", "133.3px", "240px", "301.7px"])}`);
  if (some(0.6)) style.push(`text-align: ${pick(["center", "right"])}`);
  if (some(0.3)) style.push(`line-height: ${pick(["30px", "1.3", "0.9"])}`);
  if (keeps) style.push(`white-space: ${i % 3 ? "pre-wrap" : pick(["pre-wrap", "pre-wrap", "pre", "pre-line"])}`);
  else if (i % 3 === 1 && some(0.15)) style.push("white-space: pre-line");
  if (some(0.25)) style.push(`padding: ${pick(["5px", "3.3px 12px"])}`);
  if (some(0.2)) style.push("position: relative");
  console.log(`<div style="position: relative; width: 640px; height: 360px">${el("div", style, i % 3 === 0 ? mixed(keeps) : i % 3 === 1 ? afterBlock() : spacesAtEnd())}</div>`);
}
