// Texts for `font` of a canvas, chosen before the recording. TAKEN are those that we take, and REFUSED those that are an error here, whatever
// a browser makes of them.
export const TAKEN = [
  "12px monospace", "12px ui-monospace, SFMono-Regular, Menlo, monospace", "10px sans-serif", "bold 48px Poppins", "700 48px Poppins", "400 100px \"PT Serif\", serif", "italic 20px Arial", "italic bold 20px Arial",
  "bold italic 20px Arial", "italic 300 12.5px a", "300 italic 12.5px a", "normal 12px a", "normal normal normal normal 12px a", "normal bold 12px a", "bold normal 12px a", "1 12px a", "1000 12px a", "0400 12px a", "  12px   Arial  ", "12PX Arial", "BOLD 12px Arial",
  ".5px a", "0.75px a", "0px a", "12px 'a b'", "12px a b  c, d", "12px a,b", "12px \"a, b\", 'c'", "12px é", "12px -a", "12px _a", "12px a1-b", "12px 'inherit'", "12px my default", "12px inherit me", "12px \"\"", "12px system-ui", "12px\nArial", "012px a", "350.0px a",
  // A no-break space is a letter of a name: https://drafts.csswg.org/css-syntax-3/#whitespace
  "48px Inter,\u00a0serif", "12px Open\u00a0Sans",
];
export const REFUSED = [
  "", "12px", "Arial", "12em a", "12pt a", "1.5rem a", "50% a", "large a", "12 a", "-12px a", "+12px a", "1e1px a", "12.px a", "12px/2 a", "12px/20px a", "12px / 2 a", "oblique 12px a", "oblique 10deg 12px a", "small-caps 12px a", "condensed 12px a", "bolder 12px a", "lighter 12px a",
  "0 12px a", "1001 12px a", "400.5 12px a", "bold bold 12px a", "italic italic 12px a", "bold 700 12px a", "normal normal normal normal normal 12px a", "italic normal normal normal normal 12px a", "bold12px a", "12px a,", "12px ,a", "12px a,,b", "12px 1a", "12px --", "12px a!", "12px \"a", "12px a \"b\"", "12px a\\62", "12px inherit", "12px a, initial", "12px default", "12px a, revert-layer", "12px revert",
  "calc(10px + 2px) a", "var(--a)", "inherit", "menu", "caption", "12px a; color: red", "12px/normal a",
  // So here it belongs to the unit, and there is no size.
  "12px\u00a0a", "\u00a012px a", "bold\u00a012px a",
];
