// Records which letters `text-overflow: ellipsis` leaves on a line in Chromium, and where its dots are.
//   node pkg/scene/testdata/record_dots.mjs OUT SEED COUNT
//
// No script can ask for that, so the picture decides. Below the box, the same box is drawn once for each number of
// letters: with `text-overflow: clip`, the letters after that number clear, and a "…" of its own in the style of the box.
// The number whose picture has the same bytes is the answer. If there is none, the line has "?".
// Each line of OUT has the page, and for each line of text the number of letters and the left end of the dots in 1/64 px,
// or "-" for a line without dots. Rules: https://drafts.csswg.org/css-overflow-4/#text-overflow
import { readFileSync, writeFileSync } from "node:fs"; import { pathToFileURL } from "node:url";
const [out, seed = "1", count = "100"] = process.argv.slice(2), lib = (f) => pathToFileURL(process.cwd() + "/tools/reference/lib/" + f).href;
const { launch } = await import(lib("browser.mjs")), { decode } = await import(lib("compare.mjs"));
const H = 200, W = 640, browser = await launch(), page = await browser.newPage({ viewport: { width: W, height: H } });
const url = (f) => `data:font/ttf;base64,${readFileSync("fixtures/fonts/" + f).toString("base64")}`;
await page.setContent(`<!doctype html><html lang=en><style>@font-face{font-family:Poppins;src:url(${url("poppins/Poppins-Regular.ttf")})}@font-face{font-family:"PT Serif";src:url(${url("ptserif/PT_Serif-Web-Regular.ttf")})}body{margin:0;background:#fff}.row{position:absolute;left:0;width:${W}px;height:${H}px;overflow:hidden}</style><body>`);
await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
let state = Number(seed) * 7919;
const below = (n) => (state = (state * 16807) % 2147483647) % n, pick = (a) => a[below(a.length)];
const words = "a To Yo well-known AV P. Ada WAVE the water I LT question, f T. r.".split(" "), some = (n) => Array.from({ length: n }, () => pick(words)).join(" ");

// The box with `text-overflow` is `#box`. What is hidden is given as a style for it and the HTML in it.
function make() {
  const size = pick([13.3, 16, 20, 24.5, 40]), font = pick(["Poppins", "PT Serif"]), gap = pick([0, 0, 0, 0, 1.5, 0.3, -0.5, -1, -2]);
  const own = `font: ${size}px/50px '${font}'; letter-spacing: ${gap}px; color: #112233; overflow: hidden`;
  const kind = pick(["plain", "plain", "plain", "element", "element", "element", "side", "padding", "lines", "word", "item", "loose", "block", "narrow", "seen"]);
  const text = some(2 + below(6)), span = `font-family: '${pick(["Poppins", "PT Serif"])}'; font-size: ${pick([size, 14, 30])}px; letter-spacing: ${pick([0, 0, -2, -1, 1.5])}px; color: #c0392b${below(2) ? "; background: #f1c40f" : ""}`;
  const element = `${some(1 + below(2))}${pick([" ", ""])}<span style="${span}">${some(1 + below(3))}</span>${pick([" ", ""])}${some(1 + below(3))}`;
  const one = { kind, gap, css: `${own}; white-space: nowrap`, html: text, before: "", after: "" };
  if (kind === "element") one.html = element;
  if (kind === "side") one.css += `; text-align: ${pick(["right", "center"])}`;
  if (kind === "padding") one.css += `; padding: 0 ${pick([10, 30.5])}px 0 ${pick([0, 7.25, 20])}px${below(2) ? "; box-sizing: border-box" : ""}`;
  if (kind === "lines") one.html = `${text}<br>${below(2) ? element : some(1 + below(4))}<br>${some(1 + below(4))}`;
  if (kind === "word") { one.css = own; one.html = `${pick(["a ", "To ", ""])}${pick(["WAVE-question-well-known-water", "waterquestionwater", "AVAVAVATATo"]).replaceAll("-", "")} ${pick(["To", "a I"])}`; }
  if (kind === "item") { one.before = `<div style="display: flex; width: 600px">`; one.after = `<div style="width: 30px; flex-shrink: 0; height: 10px; background: #334455"></div></div>`; one.css += "; min-width: 0; flex-shrink: 0"; }
  if (kind === "loose") one.css += `; display: flex${below(2) ? "; justify-content: center" : ""}`;
  if (kind === "block") one.html = `${text}<div>${some(1 + below(6))}</div>${below(2) ? some(1 + below(6)) : ""}`;
  if (kind === "seen") one.css = one.css.replace("overflow: hidden", "overflow: visible");
  return one;
}
const whole = (c, more, html = c.html) => `<div style="position: relative; width: ${W}px; height: ${H}px">${c.before}<div class=box style="${c.css}; ${more}">${html}</div>${c.after}</div>`;
// The lines of the box: for each letter its right end, and the baseline and the width of the dots.
const measure = (html) => page.evaluate((html) => {
  document.body.innerHTML = html; const box = document.querySelector(".box"), walk = document.createTreeWalker(box, 4), lines = [], r = document.createRange(); let at = 0;
  while (walk.nextNode()) { const n = walk.currentNode; for (let i = 0; i < n.length; i++, at++) { r.setStart(n, i); r.setEnd(n, i + 1); const list = r.getClientRects(), q = list[list.length - 1]; if (!q) continue;
    const top = Math.floor((q.top + q.bottom) / 2 / 50); if (!lines.length || lines[lines.length - 1].top !== top) lines.push({ top, left: q.left, ends: [], at: [], inner: n.parentElement !== box && getComputedStyle(n.parentElement).display === "block" }); const l = lines[lines.length - 1]; if (q.width > 0) { l.ends.push(q.right); l.at.push(at); } } }
  const s = getComputedStyle(box), b = box.getBoundingClientRect(), width = b.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), ends = b.left + b.width;
  const test = document.createElement("div"); test.style.cssText = box.style.cssText + ";display:block;position:absolute;width:max-content;padding:0;text-align:left;text-overflow:clip;top:0;left:0"; test.textContent = "…"; document.body.append(test); const dots = test.getBoundingClientRect().width;
  // Baselines, from an empty box in front of each text. The next line of the same text is 50 px below.
  const foot = (e, where) => { const m = document.createElement("b"); m.style.cssText = "display:inline-block;width:0;height:0"; e.insertBefore(m, where); const y = m.getBoundingClientRect().bottom; m.remove(); return y; };
  const own = foot(test, test.firstChild); const downs = {}; for (const w = document.createTreeWalker(box, 4); w.nextNode(); ) { const n = w.currentNode, y = foot(n.parentElement, n); downs[Math.floor(y / 50)] ??= y; } test.remove();
  return { lines, width, left: b.left, right: ends, dots, own, downs };
}, html);
const rows = []; let odd = 0;
while (rows.length < Number(count)) {
  const c = make(), wide = await measure(whole(c, "width: 5000px; text-align: left; justify-content: flex-start")), l = pick(wide.lines), k = below(l.ends.length);
  // Mostly at a limit: as wide as some letters and the dots without their letter spacing, or as all of the text, and a few 1/64 px more or less.
  const base = c.kind === "narrow" ? 2 + below(50) : below(4) === 0 ? 20 + below(400) : (below(6) === 0 ? l.ends[l.ends.length - 1] : l.ends[k] + wide.dots - c.gap) - l.left;
  const inner = Math.round(base * 64 + (below(3) ? below(5) - 2 : 0)) / 64, extra = c.css.includes("border-box") ? wide.right - wide.left - wide.width : 0;
  if (inner < 2 || inner > 560) continue;
  const width = `width: ${inner + extra}px`, m = await measure(whole(c, width)); if (m.lines.length > 4 || !m.lines.length) continue;
  const most = Math.max(...m.lines.map((q) => q.ends.length));
  const hide = (n) => { let at = 0; const gone = new Set(m.lines.flatMap((q) => q.at.slice(n))); return c.html.replace(/<[^>]*>|[^<]/g, (t) => (t.length > 1 ? t : gone.has(at++) ? `<span style="color: transparent">${t}</span>` : t)); };
  const dot = (n) => m.lines.filter((q) => n < q.ends.length && !q.inner).map((q) => { const from = Math.max(...Object.keys(m.downs).map(Number).filter((k) => k <= q.top)), y = m.downs[from] + (q.top - from) * 50 - m.own; return `<i style="position: absolute; font-style: normal; white-space: nowrap; left: ${(n ? q.ends[n - 1] : q.left) - m.left}px; top: ${y}px">…</i>`; }).join("");
  const over = (n) => `<div style="position: absolute; left: ${m.left}px; top: 0; width: ${m.right - m.left}px; height: ${H}px; ${c.css.replace("overflow: hidden", "").replace(/padding[^;]*|text-align[^;]*|display[^;]*/g, "")}; ${c.kind === "seen" ? "" : "overflow: hidden"}">${dot(n)}</div>`;
  const shown = `${width}; text-overflow: ellipsis`, list = [whole(c, shown), whole(c, width)]; for (let n = 0; n < most; n++) list.push(whole(c, width, hide(n)) + over(n));
  await page.setViewportSize({ width: W, height: H * list.length });
  await page.evaluate(([list, H]) => { document.body.innerHTML = list.map((h, i) => `<div class=row style="top:${i * H}px">${h}</div>`).join(""); }, [list, H]);
  const d = decode(await page.screenshot()).data, strip = H * W * 4, answers = [];
  await page.setViewportSize({ width: W, height: H });
  for (const q of m.lines) { const from = q.top * 50 * W * 4, to = from + 50 * W * 4, same = (i) => { for (let j = from; j < to; j++) if (d[j] !== d[i * strip + j]) return false; return true; };
    // A picture without dots is also that of dots out of sight.
    if (same(1)) { answers.push("-"); continue; }
    const fit = []; for (let n = 0; n < q.ends.length; n++) if (same(n + 2)) fit.push(n); if (fit.length !== 1) odd++;
    answers.push(fit.length === 1 ? `${fit[0]},${Math.round((fit[0] ? q.ends[fit[0] - 1] : q.left) * 64)}` : fit.length ? "-" : "?"); }
  rows.push(`${whole(c, shown).replaceAll("class=box ", "")}\t${c.kind}\t${answers.join(" ")}`);
}
writeFileSync(out, rows.join("\n") + "\n"); console.log(browser.version(), process.arch, "cases", rows.length, "lines", rows.reduce((s, r) => s + r.split("\t")[2].split(" ").length, 0), "not one answer", odd); await browser.close();
