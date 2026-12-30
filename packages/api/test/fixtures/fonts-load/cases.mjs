// What document.fonts.load() gives, written down before the recording. `faces` were added in this order: family, weight, style and range.
// `asks` are the font, the text if there is one, and the places of the faces that we expect.
// The rules: https://drafts.csswg.org/css-font-loading/#font-face-set-load and https://drafts.csswg.org/css-fonts-4/#font-style-matching.
const LATIN = "U+0-FF, U+131, U+152-153";
const CYRILLIC = "U+400-45F";
export const CASES = [
  {
    faces: [["A", "400", "normal"], ["A", "700", "normal"], ["A", "400", "italic"], ["B", "400", "normal"]],
    asks: [
      ["400 100px A", undefined, [0]], ["700 100px A", undefined, [1]], ["italic 100px A", undefined, [2]], ["italic 700 100px A", undefined, [2]], ["100px a", undefined, [0]], ["100px 'A'", undefined, [0]],
      ["100px A, B", undefined, [0, 3]], ["100px B, A", undefined, [3, 0]], ["100px A, sans-serif", undefined, [0]], ["100px sans-serif", undefined, []], ["100px A, A", undefined, [0, 0]],
      ["400 100px A", "", []], ["400 100px A", "xyz", [0]], ["0px A", undefined, [0]], ["bold 12px B", undefined, [3]], ["italic 12px B", undefined, [3]],
    ],
  },
  {
    // The next weight, https://drafts.csswg.org/css-fonts-4/#font-weight-prop: from 400 to 500 first up to 500, then down, then up.
    faces: [["W", "200", "normal"], ["W", "300", "normal"], ["W", "500", "normal"], ["W", "600", "normal"], ["W", "900", "normal"]],
    asks: [["100 1px W", undefined, [0]], ["250 1px W", undefined, [0]], ["350 1px W", undefined, [1]], ["400 1px W", undefined, [2]], ["450 1px W", undefined, [2]], ["550 1px W", undefined, [3]], ["700 1px W", undefined, [4]], ["1000 1px W", undefined, [4]]],
  },
  {
    faces: [["V", "300", "normal"], ["V", "600", "normal"], ["I", "400", "italic"], ["I", "700", "italic"], ["R", "100 900", "normal"], ["R", "950", "normal"], ["N", "normal", "normal"], ["N", "bold", "normal"]],
    asks: [["400 1px V", undefined, [0]], ["500 1px V", undefined, [0]], ["700 1px I", undefined, [3]], ["500 1px R", undefined, [4]], ["920 1px R", undefined, [5]], ["930 1px R", undefined, [5]], ["1px N", undefined, [6]], ["bold 1px N", undefined, [7]]],
  },
  {
    // One font in parts, as from Google Fonts. Without a text it is asked for a space.
    faces: [["G", "400", "normal", CYRILLIC], ["G", "400", "normal", LATIN], ["G", "700", "normal", CYRILLIC], ["G", "700", "normal", LATIN]],
    asks: [["1px G", undefined, [1]], ["700 1px G", undefined, [3]], ["1px G", "\u0416", [0]], ["1px G", "a\u0416", [0, 1]], ["1px G", "\u4e00", []], ["1px G", "\u0131", [1]], ["1px G", "\u0153", [1]], ["1px G", "\u{1f600}", []]],
  },
  {
    // The same font twice, and a range with question marks.
    faces: [["D", "400", "normal"], ["D", "400", "normal"], ["Q", "400", "normal", "U+4??"], ["Q", "400", "normal", "u+0041"]],
    asks: [["1px D", undefined, [0, 1]], ["1px Q", undefined, []], ["1px Q", "A", [3]], ["1px Q", "\u0416", [2]]],
  },
];
