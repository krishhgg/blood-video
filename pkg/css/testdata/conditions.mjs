// Asks Chromium about conditions of `@media` and `@supports`.
//
//   npm --prefix tools/reference ci
//   node pkg/css/testdata/conditions.mjs names > pkg/css/src/supports.blood
//   node pkg/css/testdata/conditions.mjs [count] [seed] > pkg/css/testdata/conditions.jsonl
//
// The first one writes the values and selectors that `@supports` in real style sheets asks for. The second one makes
// random conditions, also wrong ones: those of `@media` with the size of the window.
import { launch } from "../../../tools/reference/lib/browser.mjs";

/** From the output of Tailwind and from Bootstrap, Bulma, Pico and water.css, and what articles about `@supports` show. */
const ASKED = `display: grid|display: inline-grid|display: subgrid|display: flex|display: -webkit-flex|display: -ms-flexbox|display: -webkit-box|display: contents|display: flow-root
  |display: grid-lanes|display: masonry|grid-template-rows: masonry|grid-template-columns: subgrid|grid-template-rows: subgrid|grid-area: auto|position: sticky|position: -webkit-sticky
  |gap: 1px|gap: 1rem|grid-gap: 1px|row-gap: 1px|inset: 0|aspect-ratio: 1|aspect-ratio: 1 / 1|aspect-ratio: 1/1|aspect-ratio: 16 / 9|aspect-ratio: 16/9
  |object-fit: cover|object-fit: contain|backdrop-filter: none|backdrop-filter: blur(0)|backdrop-filter: blur(0px)|backdrop-filter: blur(1px)|backdrop-filter: blur(2px)|backdrop-filter: blur(4px)
  |backdrop-filter: blur(5px)|backdrop-filter: blur(8px)|backdrop-filter: blur(10px)|backdrop-filter: blur(12px)|backdrop-filter: blur(16px)|backdrop-filter: blur(20px)|backdrop-filter: var(--a)
  |-webkit-backdrop-filter: none|-webkit-backdrop-filter: blur(0)|-webkit-backdrop-filter: blur(1px)|-webkit-backdrop-filter: blur(2px)|-webkit-backdrop-filter: blur(4px)|-webkit-backdrop-filter: blur(5px)
  |-webkit-backdrop-filter: blur(8px)|-webkit-backdrop-filter: blur(10px)|-webkit-backdrop-filter: blur(12px)|-webkit-backdrop-filter: blur(16px)|-webkit-backdrop-filter: blur(20px)
  |filter: blur(1px)|filter: blur(5px)|filter: blur(10px)|mix-blend-mode: multiply|mix-blend-mode: screen|mix-blend-mode: overlay|mix-blend-mode: difference|mix-blend-mode: plus-lighter|background-blend-mode: multiply
  |background-clip: text|-webkit-background-clip: text|-webkit-text-fill-color: transparent|-webkit-text-stroke: 1px|-webkit-text-stroke: 1px black|-webkit-text-stroke: 1px red|clip-path: circle(50%)|clip-path: inset(0)
  |clip-path: polygon(0 0, 100% 0, 100% 100%)|clip-path: path("")|clip-path: shape(from 0 0, line to 1px 1px)|mask-image: none|-webkit-mask-image: none|mask-image: linear-gradient(black, transparent)
  |-webkit-mask-image: linear-gradient(black, transparent)|mask: url("")|-webkit-mask: url("")|mask-composite: exclude|mask-composite: intersect|-webkit-mask-composite: xor|corner-shape: squircle
  |width: 100vw|height: 100vh|height: 100dvh|height: 100svh|height: 100lvh|min-height: 100dvh|min-height: 100svh|width: 100dvw|width: 1cqw|width: fit-content|width: -webkit-fill-available|width: stretch
  |width: min-content|width: max-content|width: min(1px, 2px)|width: max(1px, 2px)|width: clamp(1px, 2px, 3px)|width: calc(1px + 1px)|width: calc(1px)|width: calc(1px * sin(1))|height: -webkit-fill-available|width: 1rem
  |font-size: clamp(1rem, 1vw, 2rem)|font-size: 1cap|font-size: 1rlh|line-height: 1lh|color: red|color: var(--a)|color: var(--color)|color: hwb(0 0% 0%)|color: lab(0% 0 0)|color: lch(0% 0 0)|color: oklab(0 0 0)|color: oklab(0% 0 0)
  |color: oklch(0 0 0)|color: oklch(0% 0 0)|color: oklch(50% 0.1 20)|color: color(display-p3 0 0 0)|color: color(display-p3 1 1 1)|color: color(display-p3 1 0 0)|color: color(srgb 0 0 0)|color: light-dark(red, red)|color: light-dark(white, black)
  |color: color-mix(in srgb, red, red)|color: color-mix(in srgb, red, blue)|color: color-mix(in srgb, red 50%, blue)|color: color-mix(in lab, red, red)|color: color-mix(in oklab, red, red)|color: color-mix(in oklch, red, red)|color: color-mix(in oklab, red, blue)
  |color: rgb(from red r g b)|color: rgb(from white r g b)|color: hsl(from red h s l)|color: oklch(from red l c h)|color: oklch(from white l c h)|color: contrast-color(red)|color: rgb(0 0 0 / 0)|color: rgb(0 0 0 / 50%)
  |background-image: linear-gradient(in lab, red, red)|background-image: linear-gradient(in oklab, red, red)|background: linear-gradient(in oklch, red, red)|background-image: image-set("a.png" 1x)|background-image: -webkit-image-set(url(a.png) 1x)
  |background: paint(a)|background-image: conic-gradient(red, blue)|background: conic-gradient(red, blue)|background: conic-gradient(red, red)|-webkit-appearance: none|appearance: none|-webkit-appearance: -apple-pay-button|appearance: base-select|contain-intrinsic-size: 1px
  |margin-trim: block|contain: paint|contain: strict|container-type: inline-size|content-visibility: auto|content-visibility: hidden|-webkit-hyphens: none|hyphens: auto|hyphens: none|text-wrap: balance|text-wrap: pretty|text-wrap: nowrap
  |text-box: trim-both cap alphabetic|text-box-trim: trim-both|text-decoration-thickness: 1px|text-underline-offset: 1px|text-decoration-skip-ink: auto|-webkit-line-clamp: 1|-webkit-line-clamp: 2|line-clamp: 2|initial-letter: 2|-webkit-initial-letter: 2
  |field-sizing: content|interpolate-size: allow-keywords|height: calc-size(auto, size)|height: auto|overflow: clip|overflow: overlay|overflow-x: clip|overflow-anchor: none|overscroll-behavior: none|overscroll-behavior: contain|scrollbar-gutter: stable
  |scrollbar-width: none|scrollbar-width: thin|scrollbar-color: auto|scrollbar-color: red red|scroll-behavior: smooth|scroll-snap-type: x mandatory|scroll-snap-align: start|animation-timeline: scroll()|animation-timeline: view()|animation-timeline: auto|animation-timeline: works
  |animation-timeline: scroll(root)|animation-range: entry|view-timeline-name: --a|view-timeline: --a|view-transition-name: none|view-transition-name: a|view-transition-class: a|offset-path: path("")|transform-style: preserve-3d|-webkit-transform-style: preserve-3d|perspective: 1px|transform: translate3d(0, 0, 0)
  |transform: translatez(0)|translate: 0|translate: none|translate: 1px|rotate: 1deg|rotate: 0deg|scale: 1|transition-behavior: allow-discrete|transition: opacity 1s allow-discrete|will-change: transform|anchor-name: --a|position-anchor: --a|position-area: top|top: anchor(bottom)|top: anchor(--a bottom)
  |padding: env(safe-area-inset-bottom)|padding: max(0px)|padding: max(0px, 1px)|padding: env(a)|padding-bottom: env(safe-area-inset-bottom)|padding-top: env(safe-area-inset-top)|padding-top: constant(safe-area-inset-top)|bottom: env(safe-area-inset-bottom)|margin-inline-start: 1px|margin-block: 1px|padding-inline: 1px|margin-inline: auto
  |font-variation-settings: normal|font-variation-settings: "wght" 400|font-variation-settings: "wdth" 115|font-variation-settings: "slnt" 0|font-feature-settings: normal|font-feature-settings: "a"|font-variant-numeric: tabular-nums|font-optical-sizing: auto|font-palette: normal|font-synthesis: none|font: -apple-system-body
  |-webkit-overflow-scrolling: touch|user-select: none|-webkit-user-select: none|pointer-events: none|touch-action: none|accent-color: red|accent-color: auto|color-scheme: dark|color-scheme: light dark|caret-color: red|image-rendering: pixelated|image-rendering: crisp-edges|image-rendering: -webkit-optimize-contrast|isolation: isolate
  |writing-mode: vertical-rl|writing-mode: vertical-lr|writing-mode: sideways-lr|justify-content: space-evenly|justify-content: start|align-items: safe center|place-items: center|place-content: center|align-content: center|column-count: 2|columns: 2|shape-outside: circle()|width: if(else: 1px)|width: attr(a px)|width: attr(a type(<length>))|opacity: 1|opacity: 0|top: 0|top: 0px
  |-webkit-appearance: button|-webkit-font-smoothing: antialiased|-webkit-font-smoothing: auto|-webkit-box-reflect: below|reading-flow: normal|x: 1px|d: path("")|r: 1px|paint-order: stroke|dynamic-range-limit: standard|zoom: 1|resize: both|all: revert|all: revert-layer|all: revert-rule|all: unset|color: revert|color: revert-layer
  |selector(:has(*))|selector(:has(a))|selector(:has(+ *))|selector(:is(*))|selector(:is(a))|selector(:where(*))|selector(:where(a))|selector(:not(a, b))|selector(:focus-visible)|selector(:focus-within)|selector(:open)|selector(:popover-open)|selector(:user-valid)|selector(:user-invalid)|selector(:state(a))|selector(:host-context(a))
  |selector(:nth-child(1 of a))|selector(:nth-child(1 of x))|selector(::marker)|selector(::backdrop)|selector(::part(a))|selector(::-webkit-scrollbar)|selector(::-webkit-details-marker)|selector(::-moz-range-thumb)|selector(::details-content)|selector(::view-transition)|selector(::scroll-button(left))|selector(::scroll-marker)|selector(::target-text)
  |selector(::highlight(a))|selector(::picker(select))|selector(::checkmark)|selector(&)|selector(& a)|selector(a > b)|selector(:dir(rtl))|selector(:lang(a))|selector(:modal)|selector(:fullscreen)|selector(:-webkit-full-screen)|selector(:-moz-focusring)|selector(:autofill)|selector(:-webkit-autofill)|selector(:hover)|selector(a)|selector(:defined)
  |font-tech(color-colrv1)|font-tech(color-colrv0)|font-tech(color-svg)|font-tech(variations)|font-tech(palettes)|font-tech(features-opentype)|font-tech(incremental)|font-format(woff2)|font-format(woff)|font-format(opentype)|font-format(truetype)|font-format(svg)|font-format(embedded-opentype)|font-format(collection)|at-rule(@layer)`
  .split("|").map((text) => text.trim());

const browser = await launch();
const page = await browser.newPage();
/** Whether a rule inside of the condition counts. */
const ask = (texts) => page.evaluate((all) => {
  const style = document.head.appendChild(document.createElement("style"));
  const root = document.documentElement;
  const out = all.map((text) => {
    style.textContent = `@supports ${text} { :root { z-index: 7 } }`;
    return getComputedStyle(root).zIndex === "7";
  });
  style.remove();
  return out;
}, texts);
const answers = await ask(ASKED.map((text) => (/^[a-z-]+\(/.test(text) ? text : `(${text})`)));

if (process.argv[2] === "names") {
  const list = (comment, name, wanted) => {
    const names = [...new Set(ASKED.filter((_, i) => answers[i] === wanted))].sort();
    let [lines, line] = [[], ""];
    for (const one of names.map((text) => JSON.stringify(text))) {
      if (line && line.length + one.length > 145) { lines.push(line); line = ""; }
      line += (line ? ", " : "") + one;
    }
    return `/// ${comment}\npriv const ${name}: [str; ${names.length}] = [\n${[...lines, line].map((l) => `    ${l},`).join("\n")}\n]\n`;
  };
  console.log(`/// What Chromium ${browser.version()} says to \`@supports\`. Made by testdata/conditions.mjs, so do not edit it.\nnamespace bvideo.css\n\n${list("Values and selectors that it takes. The text is in lower case, with one space for white space.", "SUPPORTED", true)}\n${list("Those that it does not take, of properties that it knows, and selectors.", "NOT_SUPPORTED", false)}`.trimEnd());
} else {
  const [count, first] = [Number(process.argv[2] ?? 1500), Number(process.argv[3] ?? 1)];
  let state = first;
  const pick = (n) => (state = (state * 48271) % 2147483647) % n;
  const one = (list) => list[pick(list.length)];
  const chance = (percent) => pick(100) < percent;
  const space = () => one(["", "", " ", "  ", "/**/", " /* a */ "]);
  const length = (size) => one([
    () => `${size + one([-100, -1, -0.02, -0.5, 0, 0, 0, 0.01, 0.02, 0.98, 1, 200])}px`, () => `${size / 16 + one([-1, 0, 0, 0.5])}${one(["em", "rem", "REM"])}`,
    () => `${(size * 3) / 4 + one([-1, 0, 1])}pt`, () => `${pick(30)}${one(["in", "cm", "pc", "mm", "q"])}`, () => one(["0", "-1px", "1e3px", "10", "1zed", "50%", "+640px", ".5px", "10vw", "calc(1px + 2px)", "auto"]),
  ])();
  const wrong = () => one(["(foo)", "(foo: 1)", "(min-width)", "(max-foo: 2px)", "(width: red)", "(1px < width > 2px)", "(width => 1px)", "()", "(a b c)", "foo(1)", "(hover: hover)", "(pointer: fine)", "(width < )", "(min-width > 1px)", "[a]"]);
  const feature = (width, height) => {
    const [name, size] = chance(70) ? ["width", width] : ["height", height];
    if (chance(8)) return wrong();
    const sign = () => one(["<", "<=", ">", ">=", "=", "<", "<=", ">", ">="]);
    const inner = one([
      () => `${one(["min-", "max-", "min-", "max-", ""])}${one([name, name, name.toUpperCase()])}${space()}:${space()}${length(size)}`,
      () => `${name}${space()}${sign()}${space()}${length(size)}`, () => `${length(size)}${space()}${sign()}${space()}${name}`,
      () => { const s = one([["<", "<="], [">", ">="]]); return `${length(size)}${space()}${one(s)}${space()}${name}${space()}${one(chance(95) ? s : ["<", ">"])}${space()}${length(size)}`; },
      () => one(["width", "height", "orientation", "prefers-color-scheme", "prefers-reduced-motion"]),
      () => `${one(["min-", "max-", ""])}aspect-ratio: ${one([`${width}/${height}`, `${width} / ${height}`, "1/1", "16/9", "4/3", "1", "2", "9 / 16"])}`,
      () => one(["orientation: portrait", "orientation: landscape", "ORIENTATION: Landscape", "prefers-color-scheme: dark", "prefers-color-scheme: light", "prefers-reduced-motion: reduce", "prefers-reduced-motion: no-preference"]),
    ])();
    return `(${space()}${inner}${space()})`;
  };
  const nested = (leaf, depth = 0) => {
    const part = () => (depth < 3 && chance(30) ? `(${nested(leaf, depth + 1)})` : leaf());
    if (chance(20)) return `${one(["not", "not", "NOT"])} ${part()}`;
    if (chance(45)) return part();
    const word = one(["and", "or"]);
    return Array.from({ length: 2 + pick(2) }, part).reduce((a, b) => `${a}${one([" ", "  ", " /**/ "])}${chance(97) ? word : one(["and", "or"])}${chance(97) ? " " : ""}${b}`);
  };
  const query = (width, height) => {
    const leaf = () => feature(width, height);
    if (chance(50)) return nested(leaf);
    const medium = `${one(["", "", "not ", "only ", "NOT "])}${one(["screen", "screen", "all", "print", "speech", "tv", "Screen"])}`;
    return chance(30) ? medium : `${medium} and ${chance(70) ? Array.from({ length: 1 + pick(2) }, leaf).join(" and ") : nested(leaf)}`;
  };
  const known = ASKED.map((text, i) => [text, answers[i]]);
  const support = () => {
    const [text] = one(known);
    if (chance(15)) return one(["(foo: 1)", "(--a: b)", "(--a:)", "(-moz-orient: inline)", "(top: 1zed)", "(color)", "foo(1)", "(--a: b !important)", "(-ms-ime-align: auto)", "()", "(FOO:1)"]);
    return /^[a-z-]+\(/.test(text) ? text : `(${space()}${chance(20) ? text.toUpperCase().replaceAll("SAFE-", "safe-") : text.replace(": ", `${space()}:${space()}`)}${space()})`;
  };
  const media = Array.from({ length: count }, () => {
    const [width, height] = one([[1920, 1080], [1280, 720], [1080, 1920], [640, 640], [768, 1024]]);
    const text = Array.from({ length: chance(80) ? 1 : 2 + pick(2) }, () => query(width, height)).join(one([",", ", "]));
    return [text, width, height];
  });
  const lines = new Map();
  for (const size of [...new Set(media.map(([, w, h]) => `${w} ${h}`))]) {
    const [width, height] = size.split(" ").map(Number);
    await page.setViewportSize({ width, height });
    const mine = media.filter(([, w, h]) => w === width && h === height);
    const got = await page.evaluate((all) => all.map(([text]) => matchMedia(text).matches), mine);
    mine.forEach((m, i) => lines.set(m, { media: m[0], width, height, answer: got[i] }));
  }
  for (const m of media) console.log(JSON.stringify(lines.get(m)));
  // The size of a pixel in the picture, which `--scale` changes.
  for (const scale of [1, 1.5, 2, 0.5]) {
    const sharp = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: scale });
    const ask = ["(resolution)", "(resolution: 1)", "(resolution > 1dppx) and (resolution <= 2dppx)", "(1x < resolution < 192dpi)", "(-webkit-min-device-pixel-ratio: 2), (min-resolution: 192dpi)", "(-webkit-min-device-pixel-ratio: 1.5)"];
    for (const value of ["0.5dppx", "1dppx", "1x", "1.5dppx", "2dppx", "2X", "96dpi", "144DPI", "192dpi", "300dpi", "30dpcm", "60dpcm", "calc(1x)", "2px", "0dppx", "-1x"]) for (const how of ["resolution:", "min-resolution:", "max-resolution:", "resolution <", "resolution >="]) ask.push(`(${how} ${value})`);
    const got = await sharp.evaluate((all) => all.map((text) => matchMedia(text).matches), ask);
    ask.forEach((text, i) => console.log(JSON.stringify({ media: text, width: 640, height: 360, scale, answer: got[i] })));
    await sharp.close();
  }
  const asked = Array.from({ length: count }, () => nested(support));
  const got = await ask(asked);
  asked.forEach((text, i) => console.log(JSON.stringify({ supports: text, answer: got[i] })));
}
await browser.close();
