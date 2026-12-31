// Checks that forms which declaration.blood takes for the same are the same in Chromium. It compares Chromium with itself, not with our pixels. It takes
// pictures of random elements with both, and prints those with a pixel that differs by more than 2 of 255. Exits with 1 if there is one.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/check_transforms.mjs [count] [seed]
import { launch } from "../../../tools/reference/lib/browser.mjs";

const [count, first] = [Number(process.argv[2] ?? 400), Number(process.argv[3] ?? 1)];
let state = first;
const pick = (n) => (state = (state * 48271) % 2147483647) % n;
const one = (list) => list[pick(list.length)];
const number = (low, high, digits = 2) => String(Number((low + ((high - low) * pick(100001)) / 100000).toFixed(digits)));
const length = () => one([() => `${number(-40, 40)}px`, () => `${pick(80) - 40}px`, () => `${pick(200) - 100}%`, () => "0px", () => `${number(-2, 2)}em`, () => `calc(${number(-50, 50)}% + ${pick(9)}px)`])();
const factor = () => one([() => number(-2, 2), () => number(0.5, 1.5), () => "1", () => "0.95", () => "1.05"])();
const angle = () => one([() => `${number(-180, 180)}deg`, () => "90deg", () => "0deg", () => `${number(0, 1)}turn`])();
const flat = () => one([() => "none", () => `translate(${length()}, ${length()})`, () => `scale(${factor()})`, () => `rotate(${angle()})`, () => `skewX(10deg) translateX(${length()})`])();
const origin = () => one(["", "transform-origin: 0 0; ", "transform-origin: 10px 80%; "]);

/** [what we are asked for, what we make of it] */
const KINDS = {
  single() {
    const [parts, list] = [[], []];
    if (pick(2)) { const [x, y] = [length(), length()]; const short = pick(3) === 0; parts.push(`translate: ${short ? x : one([`${x} ${y}`, `${x} ${y} 0`, `${x} ${y} 0px`])}`); list.push(`translate(${x}, ${short ? "0px" : y})`); }
    if (pick(2)) { const a = angle(); parts.push(`rotate: ${one([a, `z ${a}`, `${a} z`, `0 0 1 ${a}`])}`); list.push(`rotate(${a})`); }
    if (pick(2) || !parts.length) { const [x, y] = [factor(), factor()]; const short = pick(2); const percent = pick(4) === 0; const f = (n) => (percent ? `${Number(n) * 100}%` : n); parts.push(`scale: ${short ? f(x) : one([`${f(x)} ${f(y)}`, `${f(x)} ${f(y)} 1`])}`); list.push(`scale(${x}, ${short ? x : y})`); }
    const own = flat();
    if (own !== "none") list.push(own);
    return [`${parts.sort(() => pick(3) - 1).join("; ")}; transform: ${own}`, `transform: ${list.join(" ")}`];
  },
  /** Only whole pixels. With a fraction, a turn or a scale the pictures differ. */
  still() {
    const [x, y, z] = [one(["0", "0px", `${pick(40) - 20}px`]), one(["0", `${pick(40) - 20}px`]), one(["0", "0px", "0em", "calc(1em - 15px)"])];
    const more = one(["", "", "opacity: 0.6; ", "border-radius: 12px; box-shadow: 3px 4px 6px #0008; ", "overflow: visible; ", "background: none; "]);
    return pick(2) ? [`${more}transform: translateZ(${z})`, `${more}transform: translate(0px, 0px)`] : [`${more}transform: translate3d(${x}, ${y}, ${z})`, `${more}transform: translate(${x}, ${y})`];
  },
  corners() {
    const far = one(["calc(infinity * 1px)", "calc(1px * infinity)", "calc(Infinity * 1em)", "calc(2 * infinity * 1px + 3px)", "max(4px, infinity * 1px)"]);
    // Only those that we take: with another radius beside it the size of the infinite one shows.
    const corners = one([(r) => r, (r) => `${r} 0`, (r) => `${r} 0 0 0`, (r) => `0 ${r} ${r} 0`, (r) => `${r} ${r} 0 0`, (r) => `${r} ${r} 0 ${r}`]);
    return [`border-radius: ${corners(far)}`, `border-radius: ${corners(one(["10000000px", "100000px"]))}`];
  },
};
const page_ = (left, top, size, inner, css) => `<!doctype html><html lang="en"><style>body { margin: 0; background: #fff }</style><div style="position: absolute; left: ${left}px; top: ${top}px; width: ${size}px; padding: 7px; border: 2px solid #226; background: #fc6; overflow: hidden; font: 15px serif; ${css}">Hello AVA <b>office</b><div style="width: 20px; height: 9.5px; background: #06c"></div>${inner}</div></html>`;

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 300, height: 200 } });
const shot = async (html) => { await page.setContent(html); return page.screenshot(); };
const compare = async (a, b) => page.evaluate(async (all) => {
  const [p, q] = await Promise.all(all.map(async (text) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${text}`)).blob());
    const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height).data;
  }));
  let [most, pixels] = [0, 0];
  for (let i = 0; i < p.length; i += 4) { const d = Math.max(...[0, 1, 2].map((k) => Math.abs(p[i + k] - q[i + k]))); most = Math.max(most, d); if (d > 2) pixels += 1; }
  return [most, pixels];
}, [a.toString("base64"), b.toString("base64")]);
let bad = 0;
for (const [kind, make] of Object.entries(KINDS)) {
  let differ = 0;
  for (let i = 0; i < count; i += 1) {
    const [left, top, size, inner, base] = [number(60, 120, pick(3)), number(50, 90, pick(3)), number(40, 120, pick(2)), pick(2) ? "" : `<p style="margin: 3px; opacity: ${one(["1", "0.5"])}; transform: ${one(["translate(1.3px, 0.7px)", "rotate(20deg)", "scale(1.3)"])}">In</p>`, origin()];
    const [asked, taken] = make();
    const [a, b] = [await shot(page_(left, top, size, inner, base + asked)), await shot(page_(left, top, size, inner, base + taken))];
    if (a.equals(b)) continue;
    differ += 1;
    const [most, pixels] = await compare(a, b);
    if (most > 2) { bad += 1; if (bad <= 40) console.log(`${kind}: ${most} in ${pixels} px: left ${left} top ${top} ${inner ? "inner " : ""}${base}${asked} | ${taken}`); }
  }
  console.log(`${kind}: ${count} pairs, ${differ} not the same bytes`);
}
await browser.close();
process.exit(bad ? 1 : 0);
