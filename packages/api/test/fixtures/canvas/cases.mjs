// Small programs for a canvas of 8x6 pixels, for record.mjs in Chrome and for canvas.test.ts here. Each gets the canvas and its context, and
// can return something to compare. Rectangles are at whole pixels, so that no edge counts.
/** Close to the middle between two of the 256 steps, where the digits after the seventh one would count. */
const NEAR = "0.1 0.3 0.5 0.7 0.9 .1 0.10 0.30000000000000004 0.09999999999999999 0.7000000000000001 0.9196078431930731 0.9627450980437552 0.1196078431373 0.280392158747 0.0058823529411764705 0.07254901960784314 0.7549019608426505 0.5235294117647059 0.53137254907 0.013725490196078431 0.4647058963020 0.27647058823529413 0.8764705882352941 0.44509803921568625 0.1274509804959887 0.42941176470765535 0.23333333409224685 0.598039224209546 0.111764705884342 0.7627450980392156 0.4725490196078431 0.9941176475228063 0.39019607843137255 0.1862745106 0.1705882352941177 0.37450981472931943 0.8882352962286327 0.7666666666806652 0.6568627450980392 0.5666666668150162 0.7392156863 0.7313725938575204 0.2568627878273527 0.288235294118813 0.31568627452716 0.8725490196221437 0.38235294117928437 0.49607843137254903";
/**
 * For each of the 256 steps, an alpha changes the step at (2k + 1) / 510. Row n has 8 numbers with n + 5 decimals that are just above such a
 * place, and just below it without their last digit. So a row is one step lower if a browser cuts that digit, and rounds nothing.
 * Expected before they were recorded: 5, 6 and 7 decimals count, and 8, 9 and 10 do not. In all three forms.
 */
const ABOVE = Array.from({ length: 6 }, (_, row) => {
  const [digits, found] = [row + 5, []];
  for (let k = row * 5; found.length < 8; k += 11) {
    const number = (BigInt(2 * k + 1) * 10n ** BigInt(digits)) / 510n + 1n;
    if (number % 10n !== 0n) found.push(`0.${String(number).padStart(digits, "0")}`);
  }
  return found;
}).flat();
/** The same with numbers that would be above only if the eighth decimal were rounded. Expected: they are one step lower too. */
const ROUNDED = ABOVE.slice(16, 24).map((alpha) => `${alpha.slice(0, -1)}${Number(alpha.at(-1)) - 1}9`);
const each = (alphas, form) => (_, c) => alphas.forEach((alpha, i) => { c.fillStyle = form(alpha); c.fillRect(i % 8, Math.floor(i / 8), 1, 1); });
/** No colours, and none of them may be taken for one. Expected: a browser leaves the fillStyle as it was. */
export const NO_COLORS = ["rgba(255, 0, 0, 1.)", "rgba(255, 0, 0, 0.)", "rgb(255 0 0 / 1.)", "rgba(255, 0, 0, 1.e0)", "rgb(255\u00a00\u00a00)", "rgb(255,\u00a00, 0)", "\u00a0#f00", "#f00\ufeff", "rgb(255\v0\v0)", "\u2003red", "blac\u212a", "white\u00a0", "#f0", "#f0000", "rgb(255 0 0, 1)", "rgba(255, 0 0, 1)"];
export const CASES = {
  "white space of CSS": (_, c) => ["rgb(255\t0\n0)", "rgb(255\f0\r0)", "\t\n\f\r #f00\t\n\f\r ", "rgba(\t255\n,\f0\r, 0 ,\t1\n)"].forEach((color, i) => { c.fillStyle = color; c.fillRect(i, 0, 1, 1); }),
  "which decimals of an alpha count": each(ABOVE, (alpha) => `rgba(0,0,0,${alpha})`),
  "which decimals count with spaces": each(ABOVE, (alpha) => `rgb(0 0 0 / ${alpha})`),
  "which decimals count without a 0 in front": each(ABOVE, (alpha) => `rgba(0, 0, 0, ${alpha.slice(1)})`),
  "nothing is rounded": each(ROUNDED, (alpha) => `rgba(0, 0, 0, ${alpha})`),
  "the reviewed alphas": each(["0.0019608", "0.001960", "0.4647059", "0.464705"], (alpha) => `rgba(0,0,0,${alpha})`),
  nothing: () => {},
  "black at first": (_, c) => c.fillRect(1, 1, 2, 2),
  "hex colours": (_, c) => ["#f00", "#00ff00", "#00f8", "#11223344", "#ABC"].forEach((color, i) => { c.fillStyle = color; c.fillRect(i, 0, 1, 1); }),
  "rgb and rgba": (_, c) => ["rgb(1, 2, 3)", "rgba(200,100,50,1)", "rgb(4 5 6)", "rgb(7 8 9 / 0.5)", "rgba(300, -5, 0, 2)", "RGB(9,9,9)", " rgb( 1 , 2 , 3 ) "].forEach((color, i) => { c.fillStyle = color; c.fillRect(i, 0, 1, 1); }),
  "names": (_, c) => ["white", "Black", "transparent"].forEach((color, i) => { c.fillStyle = color; c.fillRect(i, 0, 2, 1); }),
  "alpha with many digits": (_, c) => { for (let i = 0; i < 48; i++) { c.fillStyle = `rgba(0, 0, 0,${(i * 0.618034) % 1})`; c.fillRect(i % 8, Math.floor(i / 8), 1, 1); } },
  "alpha between two bytes": (_, c) => { for (let i = 0; i < 48; i++) { c.fillStyle = `rgba(0, 0, 0, ${(i * 5 + 0.5) / 255})`; c.fillRect(i % 8, Math.floor(i / 8), 1, 1); } },
  "alpha that would be another without the cut": (_, c) => { NEAR.split(" ").forEach((alpha, i) => { c.fillStyle = `rgba(0, 0, 0, ${alpha})`; c.fillRect(i % 8, Math.floor(i / 8), 1, 1); }); },
  "alpha with an exponent": (_, c) => { c.fillStyle = "rgba(0, 0, 0,1e-7)"; c.fillRect(1, 0, 1, 1); },
  "a later one covers": (_, c) => { c.fillStyle = "#f00"; c.fillRect(0, 0, 4, 4); c.fillStyle = "#0f0"; c.fillRect(2, 2, 4, 4); },
  "negative sides": (_, c) => { c.fillStyle = "#f00"; c.fillRect(4, 4, -2, -3); c.fillStyle = "#0f0"; c.fillRect(5, 1, 2, -1); },
  "outside and larger": (_, c) => { c.fillStyle = "#f00"; c.fillRect(-3, -3, 5, 5); c.fillRect(7, 5, 100, 100); },
  "no width": (_, c) => { c.fillRect(1, 1, 0, 3); c.fillRect(1, 1, 3, 0); },
  "not finite": (_, c) => { c.fillRect(NaN, 0, 3, 3); c.fillRect(0, 0, Infinity, 3); c.fillRect(0, 0, undefined, 3); c.scale(NaN, 2); c.translate(Infinity, 0); c.fillRect(0, 0, 1, 1); },
  "texts as numbers": (_, c) => { c.fillRect("1", "2", "3", true); c.fillRect(null, 0, 1, 1); },
  "more than four": (_, c) => c.fillRect(0, 0, 1, 1, 9, 9),
  "clear all": (_, c) => { c.fillStyle = "#f00"; c.fillRect(0, 0, 4, 4); c.clearRect(0, 0, 8, 6); c.fillRect(6, 0, 1, 1); },
  "clear more than all": (_, c) => { c.fillRect(0, 0, 4, 4); c.clearRect(-1, -1, 100, 100); },
  "clear backwards": (_, c) => { c.fillRect(0, 0, 4, 4); c.clearRect(8, 6, -8, -6); },
  "clear nothing": (_, c) => { c.fillRect(0, 0, 4, 4); c.clearRect(0, 0, 0, 6); c.clearRect(NaN, 0, 8, 6); },
  "clear when empty": (_, c) => c.clearRect(2, 2, 1, 1),
  "scale": (_, c) => { c.scale(2, 3); c.fillRect(1, 1, 1, 1); c.scale(0.5, 1); c.fillRect(0, 0, 1, 1); },
  "translate, then scale": (_, c) => { c.translate(1, 2); c.scale(2, 2); c.translate(1, 0); c.fillRect(0, 0, 1, 1); },
  "setTransform forgets the others": (_, c) => { c.translate(3, 3); c.setTransform(2, 0, 0, 1, 1, 1); c.fillRect(0, 0, 1, 1); c.setTransform(1, 0, 0, 1, 0, 0); c.fillRect(0, 0, 1, 1); },
  "shapes go over each other": (_, c) => { const first = c.globalCompositeOperation; c.globalCompositeOperation = "source-over"; c.fillStyle = "#f00"; c.fillRect(0, 0, 4, 4); c.fillStyle = "#00f"; c.fillRect(2, 2, 4, 4); return [first, c.globalCompositeOperation, "globalCompositeOperation" in c]; },
  "a negative zero": (_, c) => { c.scale(-1, 1); c.fillRect(0, 0, -2, 2); },
  "a negative scale": (_, c) => { c.translate(8, 0); c.scale(-1, 1); c.fillRect(0, 0, 2, 2); },
  "clear with a scale": (_, c) => { c.fillRect(0, 0, 8, 6); c.scale(2, 2); c.clearRect(0, 0, 4, 3); c.fillRect(0, 0, 1, 1); },
  "a new size forgets everything": (canvas, c) => { c.fillStyle = "#f00"; c.scale(2, 2); c.fillRect(0, 0, 4, 4); canvas.width = 8; c.fillRect(1, 1, 1, 1); },
  "the height too": (canvas, c) => { c.fillStyle = "#f00"; c.fillRect(0, 0, 4, 4); canvas.height = 6; },
  "a size as an attribute": (canvas, c) => { c.fillRect(0, 0, 4, 4); canvas.setAttribute("width", "8"); },
  "another attribute": (canvas, c) => { c.fillRect(0, 0, 4, 4); canvas.setAttribute("data-a", "8"); canvas.style.width = "8px"; },
  "a colour of a new size": (canvas, c) => { canvas.width = 8; c.fillStyle = "#0f0"; canvas.width = 8; c.fillRect(0, 0, 1, 1); },
  "the same context": (canvas, c) => [canvas.getContext("2d") === c, canvas.getContext("2d", { alpha: true }) === c, canvas.getContext("2d", null) === c, c.canvas === canvas],
  "read a colour": (canvas, c) => { canvas.width = canvas.height = 1; c.fillStyle = "rgb(107, 114, 128)"; c.fillRect(0, 0, 1, 1); const read = c.getImageData(0, 0, 1, 1); const out = [...read.data, read.width, read.height, read.colorSpace, read.data instanceof Uint8ClampedArray]; canvas.width = 8; canvas.height = 6; return out; },
  "read an empty one": (_, c) => [...c.getImageData(0, 0, 1, 1).data],
  "a path stays after fill": (_, c) => { c.beginPath(); c.fill(); return c.fill(); },
  // Corners at whole pixels, so that no edge counts.
  "four corners": (_, c) => { c.fillStyle = "#f00"; c.beginPath(); c.moveTo(1, 1); c.lineTo(4, 1); c.lineTo(4, 3); c.lineTo(1, 3); c.closePath(); c.fill(); },
  "backwards, and not closed": (_, c) => { c.beginPath(); c.moveTo(4, 5); c.lineTo(4, 2); c.lineTo(2, 2); c.lineTo(2, 5); c.fill(); },
  "a path begins with lineTo": (_, c) => { c.lineTo(1, 1); c.lineTo(3, 1); c.lineTo(3, 4); c.lineTo(1, 4); c.fill(); },
  "the second moveTo counts": (_, c) => { c.beginPath(); c.moveTo(7, 5); c.moveTo(1, 1); c.lineTo(3, 1); c.lineTo(3, 4); c.lineTo(1, 4); c.fill(); },
  "one or two places": (_, c) => { c.beginPath(); c.fill(); c.moveTo(1, 1); c.fill(); c.lineTo(5, 5); c.closePath(); c.fill(); },
  "a place that is not finite": (_, c) => { c.beginPath(); c.moveTo(NaN, 0); c.moveTo(1, 1); c.lineTo(3, 1); c.lineTo(Infinity, 4); c.lineTo(3, 4); c.lineTo(1, 4); c.fill(); },
  "corners under a transform": (_, c) => { c.scale(2, 1); c.beginPath(); c.moveTo(0, 0); c.lineTo(1, 0); c.translate(1, 1); c.lineTo(0, 2); c.lineTo(-1, 2); c.setTransform(1, 0, 0, 1, 5, 5); c.fill(); },
  "beginPath forgets the corners": (_, c) => { c.moveTo(0, 0); c.lineTo(4, 0); c.beginPath(); c.moveTo(5, 0); c.lineTo(6, 0); c.lineTo(6, 6); c.lineTo(5, 6); c.fill(); },
  "corners stay after fill": (_, c) => { c.fillStyle = "#f00"; c.moveTo(0, 0); c.lineTo(2, 0); c.lineTo(2, 2); c.lineTo(0, 2); c.fill(); c.fillStyle = "#0f0"; c.fill(); },
  "a new size forgets the path": (canvas, c) => { c.moveTo(0, 0); c.lineTo(2, 0); c.lineTo(2, 2); c.lineTo(0, 2); canvas.width = 8; c.fill(); },
  "ellipses without a size": (_, c) => { for (const [x, y] of [[0, 2], [2, 0], [0, 0]]) { c.beginPath(); c.ellipse(4, 3, x, y, 1, 0, 2 * Math.PI); c.fill(); } c.beginPath(); c.ellipse(NaN, 3, 2, 2, 0, 0, 7); c.fill(); },
  // What packages try before they draw.
  "a pattern of an OffscreenCanvas": (_, c) => {
    const off = new OffscreenCanvas(3, 2.9), its = off.getContext("2d"), out = [off.width, off.height, off.getContext("2d") === its, its.canvas === off];
    its.fillRect(0, 0, 1, 1);
    const picture = off.transferToImageBitmap();
    return [...out, picture.width, picture.height, ...[off, picture, its.createPattern(picture, "no-repeat"), c.createPattern(picture, ""), c.createPattern(picture, null)].map(String)];
  },
  "an OffscreenCanvas that cannot be made": () => [() => OffscreenCanvas(1, 1), () => new OffscreenCanvas(), () => new OffscreenCanvas(1), () => new OffscreenCanvas(-1, 1), () => new OffscreenCanvas("a", 1), () => new OffscreenCanvas(1, 1).transferToImageBitmap(),
    () => { const off = new OffscreenCanvas(1, 1), its = off.getContext("2d"); return its.createPattern(off.transferToImageBitmap(), "sideways"); }].map((one) => { try { return String(one()); } catch (error) { return error.name; } }),
  // A size that is written to it, and what it reads then.
  ...Object.fromEntries([5, 5.9, "7", "7.5", -1, 0, NaN, null, undefined, "abc", 2 ** 31, 2 ** 31 - 1.5 - 2 ** 31, 2 ** 32 + 9, true].map((value) => [`width = ${typeof value === "string" ? JSON.stringify(value) : value}`, (canvas) => { canvas.width = value; const out = [canvas.width, canvas.getAttribute("width")]; canvas.width = 8; return out; }])),
  ...Object.fromEntries(["9", " 9", "+9", "9px", "9.9", "-9", "", "x", "1e2", "2147483648"].map((text) => [`the attribute ${JSON.stringify(text)}`, (canvas) => { canvas.setAttribute("height", text); const out = [canvas.height, canvas.getAttribute("height")]; canvas.setAttribute("height", "6"); return out; }])),
  "without a size": (canvas) => { canvas.removeAttribute("width"); canvas.removeAttribute("height"); const out = [canvas.width, canvas.height, canvas.getAttribute("width")]; canvas.width = 8; canvas.height = 6; return out; },
};
