// The questions for a check: usual ones, and 3,000 random ones with a fixed seed. SEED=3 in the environment gives others, for a set of fonts that the rules were not made with.
// The random ones have names of the fonts that are there and of some that are not, any weight, both styles, and characters from many blocks.
import { execFileSync } from "node:child_process";

let state = Number(process.env.SEED ?? 1);
/** A step of the generator of Park and Miller, "Random number generators: good ones are hard to find" (1988). */
const below = (n) => (state = (state * 48271) % 2147483647) % n;
const pick = (list) => list[below(list.length)];

/** The first family name of each font of the computer, in quotes. */
const HERE = [...new Set(execFileSync("fc-list", ["-f", "%{family[0]}\n"], { encoding: "utf8", maxBuffer: 1 << 28 }).split("\n"))].filter((name) => /^[^'\\,]+$/.test(name)).sort().map((name) => `'${name}'`);
const NAMES = ["Arial", "Helvetica", "Times New Roman", "Times", "Courier New", "Courier", "Calibri", "Cambria", "Georgia", "Verdana", "Menlo", "Consolas", "Segoe UI", "Roboto",
  "'serif'", "'sans-serif'", "'monospace'", "'system-ui'", "sans", "ui-monospace", "ui-serif", "-apple-system", "cursive", "Poppins", "Poppins", "Poppins"];
const LAST = ["", "", "sans-serif", "serif", "monospace", "system-ui", "emoji"];
// Blocks of Unicode whose letters stand alone: no joining, no marks, no right-to-left text.
const BLOCKS = [[0xa1, 0xac], [0xae, 0x17f], [0x180, 0x24f], [0x250, 0x2af], [0x391, 0x3a1], [0x3a3, 0x3ce], [0x400, 0x45f], [0x48a, 0x4ff], [0x531, 0x556], [0x10d0, 0x10f0], [0x1e00, 0x1eff], [0x2010, 0x2027], [0x2030, 0x205e],
  [0x20a0, 0x20bf], [0x2100, 0x214f], [0x2150, 0x218b], [0x2190, 0x21ff], [0x2200, 0x22ff], [0x2300, 0x23ff], [0x2460, 0x24ff], [0x2500, 0x257f], [0x2580, 0x25ff], [0x2600, 0x26ff], [0x2700, 0x27bf], [0x27f0, 0x27ff], [0x2b00, 0x2b73],
  [0x3041, 0x3096], [0x30a1, 0x30fa], [0x3131, 0x3163], [0x4e00, 0x9fff], [0xac00, 0xd7a3], [0x1d400, 0x1d454], [0x1f300, 0x1f3fa], [0x1f400, 0x1f64f], [0x1f680, 0x1f6c5], [0x1f900, 0x1f9ff]];
const character = () => {
  for (;;) {
    const [low, high] = pick(BLOCKS), c = String.fromCodePoint(low + below(high - low + 1));
    if (/^\p{Assigned}$/u.test(c)) return c;
  }
};
const family = () => [...Array.from({ length: below(4) }, () => pick(below(2) === 0 ? HERE : NAMES)), pick(LAST)].filter((name) => name !== "").join(", ");

// What style sheets of real projects ask for, and the symbols and emoji that turn up in their texts.
const USUAL = ["Arial, sans-serif", "Helvetica Neue, Helvetica, Arial, sans-serif", "Inter, system-ui, sans-serif", "Georgia, serif", "Menlo, Consolas, monospace", "Courier New, monospace", "Times New Roman", "Poppins", "Poppins, sans-serif",
  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', Courier New, monospace", "ui-serif, Georgia, Cambria, Times New Roman, Times, serif", "ui-sans-serif, system-ui, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji'",
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", "sans-serif", "serif", "monospace", "system-ui", ""];
const SYMBOLS = ["✔", "ℹ", "•", "€", "…", "’", "→", "←", "✓", "✗", "★", "❤", "☀", "™", "⚡", "✨", "🎉", "👋", "😄", "💸", "👤", "🚀", "🔥", "👍", "✅", "❌"];
const HUNDREDS = [100, 200, 300, 400, 500, 600, 700, 800, 900], STYLES = ["normal", "italic"];
const usual = USUAL.flatMap((family) => [
  ...HUNDREDS.flatMap((weight) => STYLES.map((style) => ({ family, weight, style, text: "Hamburg" }))),
  ...SYMBOLS.flatMap((text) => [400, 700].map((weight) => ({ family, weight, style: "normal", text }))),
]);
const random = Array.from({ length: 3000 }, (_, i) => ({
  family: family(),
  weight: [400, pick(HUNDREDS), 1 + below(1000)][below(3)],
  style: below(3) === 0 ? "italic" : "normal",
  text: i % 3 === 0 ? "Hamburg" : character(),
}));
export const QUESTIONS = [...usual.map((q) => ({ ...q, usual: true })), ...random.map((q) => ({ ...q, usual: false }))];
