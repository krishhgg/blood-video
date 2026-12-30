// Records which values of `animation` do something in Chromium, for motion_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_animations.mjs > pkg/scene/testdata/animations.tsv
//
// The first line is the style sheet. Each other line has a value and `moves` or `still`. It moves if the computed opacity
// is anything but 1 at one of the times below, which are set for each animation of the element.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const css = '@keyframes k { from { opacity: 0.2 } to { opacity: 0.6 } } @media print { @keyframes p { from { opacity: 0.2 } } } @layer a { @keyframes "l" { from { opacity: 0.2 } } }';
const TIMES = [0, 500, 1000, 1500, 5500, 20000];
const cases = ["none", "k", "k 0s infinite", "k 1s 5s", "2 k 1s ease-in alternate", "forwards k 0s", "zed 1s, k 0s", "zed 1s, k 1s", "none 1s, l 1s", "k 1s -2s", "0 k 1s", "0 k 1s both"];
for (const name of ["k", "K", "none", "zed", "p", "l", "'k'", "'zed'"]) for (const time of ["", " 0s", " 1s"]) for (const delay of time ? ["", " 1s"] : [""]) for (const fill of ["", " forwards", " backwards", " both"]) for (const state of ["", " paused"]) cases.push(name + time + delay + fill + state);

const browser = await launch();
const page = await browser.newPage();
await page.setContent(`<!doctype html><style>${css}</style><body></body>`);
const lines = await page.evaluate(({ cases, TIMES }) => [...new Set(cases)].map((value) => {
  if (!CSS.supports("animation", value)) throw new Error(`not taken: ${value}`);
  const e = document.createElement("div");
  e.style.animation = value;
  document.body.append(e);
  const all = e.getAnimations();
  const moves = TIMES.some((time) => {
    for (const a of all) a.currentTime = time;
    return getComputedStyle(e).opacity !== "1";
  });
  e.remove();
  return `${value}\t${moves ? "moves" : "still"}`;
}), { cases, TIMES });
await browser.close();
console.log([css, ...lines].join("\n"));
