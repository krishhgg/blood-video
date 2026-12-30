// Records where Chromium puts elements on an `offset-path`, for the tests of pkg/scene.
//
//   npm ci --prefix tools/reference && npx --prefix tools/reference playwright install --only-shell chromium
//   node pkg/scene/testdata/record_offsets.mjs places 20260 600 > pkg/scene/testdata/offsets.tsv
//   node pkg/scene/testdata/record_offsets.mjs corners > pkg/scene/testdata/offset-corners.tsv
//
// The first takes a seed and a number of random elements. The second has elements exactly on the corners of paths
// without a radius, and at their start.
//
// Each line has the style of the holder, the style of the element, and x,y in px of three corners of the
// element, seen from the upper left corner of the holder's border box: upper left, upper right, lower left.
// Three points say how it is turned, too. Uses the browser of the reference pages.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = Number(process.argv[3] ?? 1) >>> 0;
const next = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (chance) => next() < chance;
// In steps of 1/4 px, which layout does not round.
const length = (from, to) => `${from + Math.floor(next() * (to - from) * 4) / 4}px`;
const between = (from, to, digits) => (from + next() * (to - from)).toFixed(digits);

const cases = [];
if (process.argv[2] === "corners") {
  for (const [w, h] of [[160, 160], [310, 90], [70, 410], [512, 128], [99.5, 60.25], [384, 640], [271, 143], [48, 720], [900, 500]]) {
    const distances = ["0px", "0%", "50%", "100%", "-100%", "-50%", "300%"];
    for (const sum of [w, w + h, 2 * w + h, 2 * w + 2 * h, -h, -h - w, -h - 2 * w, 3 * w + 2 * h, 4 * w + 3 * h]) distances.push(`${sum}px`);
    for (const distance of distances) cases.push([`width: ${w}px; height: ${h}px`, `width: 44px; height: 26px; offset-path: rect(0 auto auto 0); offset-distance: ${distance}`]);
  }
} else {
  for (let n = 0; n < Number(process.argv[4] ?? 600); n++) {
    if (n % 3 !== 0) {
      // More than half of the radii are close to the smallest one that is drawn, which is 25 px. A third of them are
      // written larger than the box allows.
      const radius = some(0.6) ? 25 + Math.floor(next() * 100) / 4 : 50 + Math.floor(next() * 1000) / 4;
      const more = () => Math.floor(next() * 1600) / 4;
      const isCut = some(0.33);
      const sides = [2 * radius + (isCut ? 0 : more()), 2 * radius + more()];
      if (some(0.5)) sides.reverse();
      const border = some(0.3) ? `; border: ${pick(["1px", "2px", "7px"])} solid` : "";
      cases.push([`width: ${sides[0]}px; height: ${sides[1]}px${border}`, `width: ${length(4, 300)}; height: ${length(4, 300)}; offset-path: rect(0 auto auto 0 round ${radius + (isCut ? 0.25 + more() : 0)}px); offset-distance: ${between(0, 100, 3)}%`]);
      continue;
    }
    const holder = `width: ${length(30, 900)}; height: ${length(30, 700)}${some(0.3) ? `; border: ${pick(["1px", "2px", "7px"])} solid` : ""}`;
    const own = `width: ${length(4, 300)}; height: ${length(4, 300)}`;
    const edge = () => pick(["0", "auto", "auto", length(0, 60), `${between(0, 40, 1)}%`]);
    const far = () => pick(["auto", "auto", length(60, 500), `${between(40, 110, 1)}%`]);
    const more = some(0.4) ? pick(["; transform: rotate(33deg)", "; transform: translateX(17px) scale(1.5)", "; transform-origin: 0 0", "; transform-origin: 80% 7px; transform: scale(2, 1)", "; left: 13px; top: 29px", "; right: 5px; bottom: 9px"]) : "";
    cases.push([holder, `${own}; offset-path: rect(${edge()} ${far()} ${far()} ${edge()}); offset-distance: ${some(0.5) ? `${between(-250, 250, 3)}%` : `${between(-3000, 3000, 2)}px`}${more}`]);
  }
}

const dot = (place) => `<i style="position: absolute; width: 0; height: 0; ${place}"></i>`;
const dots = dot("left: 0; top: 0") + dot("right: 0; top: 0") + dot("left: 0; bottom: 0");
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
for (const [holder, element] of cases) {
  await page.setContent(`<!DOCTYPE html><body style="margin: 0"><div style="position: absolute; left: 0; top: 0; box-sizing: border-box; ${holder}"><div style="position: absolute; box-sizing: border-box; ${element}">${dots}</div></div></body>`);
  const points = await page.evaluate(() => {
    // Chromium leaves a new element where a holder without a size would have it, until its style changes once.
    const { style } = document.querySelector("div > div");
    const distance = style.offsetDistance;
    document.body.getBoundingClientRect();
    style.offsetDistance = "7px";
    document.body.getBoundingClientRect();
    style.offsetDistance = distance;
    return [...document.querySelectorAll("i")].map((i) => { const b = i.getBoundingClientRect(); return `${b.x},${b.y}`; }).join(" ");
  });
  console.log(`${holder}\t${element}\t${points}`);
}
await browser.close();
