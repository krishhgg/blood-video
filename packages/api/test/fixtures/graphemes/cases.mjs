// Where the characters of a text begin and end. EXPECTED was written from the rules of https://www.unicode.org/reports/tr29/ before
// Chrome was asked. PASS LINE: 0 blocks and 0 texts may differ. KEPT is made after the code is finished.

/** The parts of a text, each one character for a reader. */
export const EXPECTED = [
  ["a", "b", " ", "c"],
  ["\r\n", "\n", "\r", "a"],
  ["e\u0301", "e", "\u00e9"],
  ["\u{1f1e9}\u{1f1ea}", "\u{1f1eb}\u{1f1f7}", "\u{1f1e9}", "a"],
  ["\u{1f468}\u200d\u{1f469}\u200d\u{1f467}", "\u{1f44d}\u{1f3fd}", "\u2764\ufe0f\u200d\u{1f525}", "\u2764"],
  ["a\u200d", "\u{1f525}"],
  ["\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}", "1\ufe0f\u20e3"],
  ["\ud55c", "\uae00", "\u1112\u1161\u11ab", "\uac00\u11a8", "\uac01", "\u1161"],
  ["\u0e17", "\u0e19\u0e33", "\u0e01\u0e49"],
  ["\u65e5", "\u672c", "\u304b\u3099", "\u00ad", "\u200b", "x"],
  // By the report, half of a surrogate pair stands alone, and that was the expectation: "\ud800", "\u0301". Chrome keeps the accent with it.
  ["\u0301", "\n", "\u0301\u0301", "\ud800\u0301"],
  ["\u0928", "\u092e", "\u0938\u094d\u0924\u0947", " ", "\u0939\u093f", "\u0928\u094d\u0926\u0940"],
  ["\u0915\u094d\u200d\u0937", "\u0915\u094d\u200c", "\u0937", "\u0915\u094d", "a", "\u0905\u094d", "\u0915"],
];
/** What the code refuses, as in src/graphemes.ts. */
export const REFUSED = /(?!\p{Script=Devanagari})[\p{Mc}\p{Cn}\u0600-\u0605\u06dd\u070f\u0890\u0891\u08e2\u{110bd}\u{110cd}\p{Script=Balinese}\p{Script=Bengali}\p{Script=Chakma}\p{Script=Dives_Akuru}\p{Script=Gujarati}\p{Script=Javanese}\p{Script=Kawi}\p{Script=Kharoshthi}\p{Script=Khmer}\p{Script=Kirat_Rai}\p{Script=Malayalam}\p{Script=Masaram_Gondi}\p{Script=Meetei_Mayek}\p{Script=Myanmar}\p{Script=Oriya}\p{Script=Sharada}\p{Script=Soyombo}\p{Script=Sundanese}\p{Script=Tai_Tham}\p{Script=Telugu}\p{Script=Tulu_Tigalari}\p{Script=Zanabazar_Square}]/u;

/** One character of each kind that the rules know. */
const KINDS = ["a", "\r", "\n", "\u0301", "\u200d", "\u{1f1e9}", "\u1100", "\u1161", "\u11a8", "\uac00", "\uac01", "\u2764", "\u0e33", "\u{1f3fd}", "\u0915", "\u094d", "\u0940"];
/** Every character of a block next to every kind, on both sides, and between two pictures. */
export function around(c) {
  return `\u0915\u094d${c}\u0915-${c}\u094d\u0915-${KINDS.map((kind) => `${c}${kind}${c}`).join("-")}-\u2764${c}\u200d\u2764-${c}${c}`;
}
export const BLOCK = 256;
/** Blocks of only Chinese characters or private ones are all the same, so one in 16 is enough. */
export const BLOCKS = Array.from({ length: 0x110000 / BLOCK }, (_, at) => at).filter((at) => at % 16 === 0 || !((at >= 0x34 && at < 0x9f) || (at >= 0xe0 && at < 0xf9) || at >= 0x200) || at === 0xe00 || at === 0xe01);
/** [number of characters that are refused, a hash (FNV-1a) of where all the others begin and end] */
export function look(block, boundaries, isRefused) {
  let [left, hash] = [0, 0x811c9dc5];
  for (let code = block * BLOCK; code < (block + 1) * BLOCK; code++) {
    const c = String.fromCodePoint(code);
    if (isRefused(c)) {
      left++;
      continue;
    }
    for (const at of boundaries(around(c))) hash = Math.imul(hash ^ at, 0x01000193) >>> 0;
  }
  return [left, hash.toString(16)];
}

/** A fixed series, so that the page and the test have the same texts. The factors are those of our Math.random(). */
let state;
const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
const one = (list) => list[Math.floor(random() * list.length)];
// All of these are older than Unicode 13, so every Node knows them.
const PARTS = [KINDS, [..."\u200d\u2764\u{1f469}\u{1f3fd}\ufe0f\u{1f9b0}"], [..."\u1100\u1161\u11a8\uac00\uac01\ud55c"], [..."\u{1f1e9}\u{1f1ea}\u200d\u0301a"], [..."abc \n\r\t.,e\u0301\u0308"], [..."\u0e01\u0e33\u0e49\u0e81\u0eb3\u05d0\u05b0\u0627\u064b"], [..."\u0915\u0937\u0958\u0905\u094d\u094d\u094d\u093c\u0940\u0902\u200d\u200c"], ["\ud800", "\udc00", "\u200b", "\u200c", "\u2028", "\u00ad", "\u{e0067}", "\u{e007f}", "\ufeff"]];
function series(seed, count) {
  state = seed;
  return Array.from({ length: count }, () => {
    const mixed = random() < 0.4;
    const list = one(PARTS);
    return Array.from({ length: Math.floor(random() * 13) }, () => one(mixed ? one(PARTS) : list)).join("");
  });
}
export const RANDOM = series(20270201, 6000);
export const KEPT = series(24157817, 6000);
