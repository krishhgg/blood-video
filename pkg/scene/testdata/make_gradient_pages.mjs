// Pages with 60 random gradients each, in boxes at places between pixels: node make_gradient_pages.mjs OUT SEED
// With SEED=81 it writes the pages gradient-*-81.html of fixtures/layout, and tools/reference/capture-layout.mjs records them.
// The limit, set before seeds 81 and 82 were recorded on Linux x86-64: in all 480 cells no pixel is more than 2 steps of 255 off
// whose centre is more than 0.01 px (along the gradient) from a hard change of colour. docs/css.md, "Gradients", has the result.
import { writeFileSync } from "node:fs"; const out = process.argv[2]; const seed = process.argv[3]; let base = +seed * 10;
for (const name of ["gradient-lines", "gradient-ovals", "gradient-repeats", "gradient-rare"]) {
  let s = base++; const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 8) / 16777216, pick = (l) => l[Math.floor(rnd() * l.length)], num = (a, b) => +(a + rnd() * (b - a)).toFixed(1); const cells = [];
  const old = () => pick(["#c81e1e", "#0a5adc", "#ffd24a", "#fff", "#000", "rgba(20, 160, 90, 0.4)", "transparent", "hsl(280 60% 50%)"]);
  // All of them inside of sRGB.
  const wide = () => pick(["oklch(0.6 0.12 30)", "oklch(0.7 0.1 150)", "oklch(0.55 0.1 260 / 0.5)", "oklab(0.8 0.02 0.08)", "color-mix(in oklab, red 40%, blue)", "lab(60 20 -30)", "color(srgb 0.2 0.5 0.9)", "oklch(0.7 0.1 150 / 0)"]);
  const missing = () => pick(["oklch(0.7 none none)", "oklab(none 0.05 0.05)", "rgb(200 none 40)", "oklch(0.6 0.12 30 / none)", "oklch(none 0 0)", "hsl(none 0% 50%)"]);
  const stops = (color, places) => { const n = pick([2, 2, 3, 4]); let at = pick([0, 0, 10, 20, -10, -25, -30]); return Array.from({ length: n }, () => { const c = color(); if (!places || rnd() < 0.3) return c; at += pick([0, 12, 25, 37]); return `${c} ${rnd() < 0.7 ? `${at}%` : `${Math.round(at / 3)}px`}`; }).join(", "); };
  const line = () => pick(["", "to right, ", "to top left, ", "45deg, ", "to bottom, ", `${num(0, 360)}deg, `]);
  const size = () => pick(["", "circle", "ellipse", "closest-side", "circle closest-side", "farthest-side", "circle farthest-side", "farthest-corner", "circle farthest-corner", "closest-corner", "circle closest-corner", `${num(8, 30)}px`, `${num(8, 30)}px ${num(10, 60)}%`]);
  const at = () => pick(["", "at center", "at 30% 70%", "at top left", `at ${num(5, 30)}px ${num(5, 30)}px`, "at -10% 120%"]);
  const oval = () => { const t = `${size()} ${at()}`.trim(); return t && `${t}, `; };
  // A repeating circle without a size is refused by name.
  const filled = () => { let t; do t = oval(); while (/closest-(side|corner) at top left/.test(t)); return t; };
  const space = (t) => { const k = pick(["", "", "", "in oklab", "in srgb"]); return k ? (t ? t.replace(/, $/, ` ${k}, `) : `${k}, `) : t; };
  const color = () => (rnd() < 0.4 ? wide() : old());
  const short = () => { const a = num(0, 6), b = a + num(3, 9); return pick([`${color()} ${a}px, ${color()} ${b.toFixed(1)}px`, `${color()}, ${color()} ${pick([10, 20, 25])}%`, `${color()} 0 3px, ${color()} 3px 7px`, `${color()} -4px, ${color()} 5px, ${color()} 9px`]); };
  while (cells.length < 60) { const i = cells.length, mixed = rnd() < 0.5;
    const g = { "gradient-lines": () => `linear-gradient(${space(line())}${stops(mixed ? color : old, true)})`, "gradient-ovals": () => `radial-gradient(${space(oval())}${stops(mixed ? color : old, true)})`,
      "gradient-repeats": () => (rnd() < 0.5 ? `repeating-linear-gradient(${space(line())}${short()})` : `repeating-radial-gradient(${space(filled())}${short()})`),
      "gradient-rare": () => pick([() => `linear-gradient(${space(line())}${pick([`${missing()}, ${color()}`, `${color()}, ${missing()}, ${color()}`, `${color()}, ${missing()}`, `${missing()}, ${missing()}`])})`, () => `radial-gradient(${pick(["0px", "0px 20px", "20px 0px", "closest-side at left", "circle closest-side at top"])}, ${color()}, ${color()} 9px)`, () => `repeating-radial-gradient(circle, ${color()} 10px, ${color()} 10px)`, () => `repeating-linear-gradient(${color()} 40%, ${color()} 40%)`,
        () => `linear-gradient(${color()} 40%, ${color()} 40%)`, () => `radial-gradient(circle, ${color()} -10px, ${color()} -10px)`, () => `linear-gradient(${wide()})`, () => `radial-gradient(${color()} 50%)`, () => `radial-gradient(circle, ${color()} -9px, ${color()} 12px, ${color()} 20px)`])() }[name]();
    const w = num(30, 46), h = num(28, 44);
    cells.push(`      <div style="position: absolute; left: ${(i % 10) * 64 + num(8, 12)}px; top: ${Math.floor(i / 10) * 60 + num(6, 10)}px; width: ${w}px; height: ${h}px; background-image: ${g}"></div>`); }
  writeFileSync(`${out}/${name}-${seed}.html`, `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="utf-8" />\n    <title>${name}</title>\n    <link rel="stylesheet" href="fonts.css" />\n  </head>\n  <body>\n    <div id="root" style="position: relative; width: 640px; height: 360px; background-color: #ffffff; overflow: hidden">\n${cells.join("\n")}\n    </div>\n  </body>\n</html>\n`); }
