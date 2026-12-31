// Records the `opacity` that `steps()` gives right after each of its steps in Chromium, for animation_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_exact_steps.mjs > pkg/scene/testdata/exact-steps.jsonl
//
// `times` are exactly on a step. The browser is asked 0.005 ms later, as late as it is when it makes our references.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = 11;
const below = (n) => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) >>> 8) % n;
const pick = (list) => list[below(list.length)];
const cases = Array.from({ length: 500 }, () => {
  const [duration, delay, count, turns] = [pick([300, 700, 1000, 1100, 1700, 2300]), pick([0, 200, 350, 900, -100]), pick([2, 3, 5, 6, 7, 10, 12]), pick([1, 2, 3, 6])];
  const times = Array.from({ length: 6 }, () => delay + ((below(turns) * count + below(count + 1)) * duration) / count).map((time) => Math.max(time, 0)).sort((a, b) => a - b);
  return { animation: `a ${duration / 1000}s steps(${count}, ${pick(["start", "end", "jump-both", "jump-none"])}) ${delay / 1000}s ${turns} ${pick(["normal", "reverse", "alternate", "alternate-reverse"])} both`, times };
});
const browser = await launch();
const page = await browser.newPage();
const lines = await page.evaluate((cases) => {
  const css = document.createElement("style");
  css.textContent = "@keyframes a { from { opacity: 0 } to { opacity: 1 } }";
  document.head.append(css);
  return cases.map((one) => {
    const e = document.createElement("div");
    e.style.animation = one.animation;
    document.body.append(e);
    const [a] = e.getAnimations();
    const values = one.times.map((time) => {
      a.currentTime = time + 0.005;
      return Number(getComputedStyle(e).opacity);
    });
    e.remove();
    return { ...one, values };
  });
}, cases);
await browser.close();
console.log(lines.map((line) => JSON.stringify(line)).join("\n"));
