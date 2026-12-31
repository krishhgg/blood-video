// Records the `opacity` that `steps()` gives before the start and after the end of an animation in Chromium, for animation_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_steps.mjs > pkg/scene/testdata/steps.jsonl
//
// Every mix of the lists below. An animation of 1 s with a delay of 1 s, at 0, 999, 1000, 1001 and 9000 ms after the start,
// and 0.005 ms later, as late as the browser is when it makes our references.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const cases = [];
for (const steps of ["steps(2, start)", "steps(2, end)", "steps(3, jump-both)", "steps(3, jump-none)", "step-start", "step-end", "linear"])
  for (const turn of ["normal", "reverse", "alternate", "alternate-reverse"])
    for (const count of ["0", "1", "1.25", "1.5", "2", "2.5"])
      for (const middle of ["", "50% { opacity: 0.25 } "]) for (const fill of ["both", "forwards"]) cases.push({ keyframes: `from { opacity: 0 } ${middle}to { opacity: 1 }`, animation: `a 1s ${steps} 1s ${count} ${turn} ${fill}` });

const browser = await launch();
const page = await browser.newPage();
const lines = await page.evaluate((cases) => cases.map((one) => {
  const css = document.createElement("style");
  css.textContent = `@keyframes a { ${one.keyframes} }`;
  document.head.append(css);
  const e = document.createElement("div");
  e.style.animation = one.animation;
  document.body.append(e);
  // One after the other, as in a video: while the progress stays the same, Chromium keeps the value of the time before.
  const [a] = e.getAnimations();
  const values = [0, 999, 1000, 1001, 9000].map((time) => {
    a.currentTime = time + 0.005;
    return Number(getComputedStyle(e).opacity);
  });
  e.remove();
  css.remove();
  return { ...one, values };
}), cases);
await browser.close();
console.log(lines.map((line) => JSON.stringify(line)).join("\n"));
