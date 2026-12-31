// Records which values Chromium takes for a custom property whose `@property` has the syntax `<color>`, for color_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/css/testdata/record_colors.mjs > pkg/css/testdata/colors.tsv
//
// Each line has a value and what is computed, or `-` if the browser drops it.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = 5;
const next = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(next() * list.length)];

// CSS Color Module Level 4, section 6.1.
const NAMED = `aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen`.split(" ");
// The system colours of section 6.2 and of appendix A.
const SYSTEM = `AccentColor AccentColorText ActiveText ButtonBorder ButtonFace ButtonText Canvas CanvasText Field FieldText GrayText Highlight HighlightText
  LinkText Mark MarkText SelectedItem SelectedItemText VisitedText ActiveBorder ActiveCaption AppWorkspace Background ButtonHighlight ButtonShadow
  CaptionText InactiveBorder InactiveCaption InactiveCaptionText InfoBackground InfoText Menu MenuText Scrollbar ThreeDDarkShadow ThreeDFace
  ThreeDHighlight ThreeDLightShadow ThreeDShadow Window WindowFrame WindowText`.split(/\s+/);
const OTHERS = `transparent currentcolor notacolor none auto normal bold solid inset center left both all screen black1 blackk darkblack lightred lightblack
  darkyellow lightorange lemon cream bronze copper rose ruby amber emerald sapphire jade charcoal mustard mauve lilac apricot taupe zinc stone neutral rgb hsl oklch
  color text link hover white-smoke dark-blue sky slate accent primary secondary foreground muted border card popover destructive sidebar chart input ring
  invert opaque clear desktop dialog status buttonhover fieldborder from in srgb sans-serif a b x red5 e1 -red -- --red -webkit-link -webkit-activelink
  -webkit-text -webkit-focus-ring-color -internal-light-dark -moz-default-color`.split(/\s+/);
const FIXED = ["#fff", "#FFF8", "#a1B2c3", "#11223344", "#ff", "#fffff", "#ggg", "#1234567", "#123456789", "#f", "#fgh", "#xyzxyz", "#fff ", "red blue", "red 1", "1 red", "1", "0", "10px", "50%", "1e3", '"red"', "url(red)",
  "red,", "red, blue", "red / 50%", "(red)", "{red}", "[red]", "RED", "Transparent", "CurrentColor", "r\\65 d", "red/**/", "/**/red", "red/**/blue", "#fff #000", "+", "/", "foo(1)", "foo(red)", "calc(1)", "calc(1px + 2px)", "min(1, 2)", "max(1)",
  "clamp(1, 2, 3)", "blur(2px)", "scale(2)", "translate(1px)", "linear-gradient(red, blue)", "cubic-bezier(0, 0, 1, 1)", "attr(x)", "attr(x type(<color>), red)", "env(x)", "env(x, red)", "if(else: red)", "light-dark(red, blue)",
  "contrast-color(red)", "device-cmyk(0 0 0 0)", "alpha(from red / 50%)", "color-contrast(red vs blue, green)", "color-adjust(red)", "rgb(from red r g b)", "rgb(from red r g b / 50%)", "color(srgb 1 0 0)", "color(display-p3 1 0 0 / 50%)", "color(srgb 1 0)", "color(foo 1 0 0)",
  "gray(50)", "rgbx(1 2 3)", "hsv(1 2 3)", "cmyk(0 0 0 0)", "theme(red)", "--alpha(red / 50%)", "--foo(1)", "-webkit-gradient(1)", "image(red)", "rgb()", "rgb(red)", "rgb(1)", "rgb(1 2)", "rgb(1 2 3 4)", "rgb(1, 2, 3, 4)", "rgb(1, 2 3)", "rgb(1 2, 3)",
  "rgb(1 2 3) red", "rgb(1 2 3) rgb(1 2 3)", "rgb (1 2 3)", "rgb(1 2 3", "rgb(calc(1 + 1) 2 3)", "rgb(1em 2 3)", "rgb(300 -5 3)", "RGB(1 2 3)", "rgb(/**/1/**/2/**/3)", "rgb(1,/**/2,3)", "rgb(1 2 3/.5)", "rgb(1 2 3 / .5 .5)", "rgb(1 2 3 / )",
  "color-mix(in oklab, red, blue)", "color-mix(in oklab, red 20%, transparent)", "color-mix(in oklab, 20% red, transparent)", "color-mix(in srgb, red 20%, blue 30%)", "color-mix(in srgb, red 0%, blue 0%)", "color-mix(in srgb, red 120%, blue)",
  "color-mix(in srgb, red -1%, blue)", "color-mix(in oklch, red, blue)", "color-mix(in oklch longer hue, red, blue)", "color-mix(in foo, red, blue)", "color-mix(red, blue)", "color-mix(in srgb, red)", "color-mix(in srgb, red, blue, green)", "color-mix(in srgb red, blue)",
  "color-mix(in oklab, oklch(62.3% .214 259.815) 20%, transparent)", "color-mix(in oklab, color-mix(in oklab, red 50%, blue) 20%, transparent)", "color-mix(in oklab, foo 20%, transparent)", "color-mix(in oklab, currentcolor 50%, transparent)",
  "color-mix(in oklab, red calc(20% + 5%), transparent)", "color-mix(in srgb, red 20, blue)"];
const number = () => pick(["0", "1", "12", "255", "300", "-5", ".5", "0.25", "+3", "1e2", "62.3", "99.99"]);
const percent = () => pick(["0%", "50%", "100%", "120%", "-5%", "62.3%", "+7%", ".5%"]);
const angle = () => pick(["0deg", "120deg", "-30deg", ".5turn", "3.14rad", "200grad", "90DEG"]);
const odd = () => pick(["none", "none", "1px", "1em", "red", "calc(1)", "#fff", "auto"]);
const names = ["rgb", "rgba", "hsl", "hsla", "hwb", "lab", "lch", "oklab", "oklch"];
const has_hue = { hsl: 0, hsla: 0, hwb: 0, lch: 2, oklch: 2 };
const list = [...NAMED, ...SYSTEM, ...OTHERS, ...FIXED];
for (let i = 0; i < 1500; i++) {
  const name = pick(names);
  const kind = pick(["number", "percent", "mixed", "mixed", "odd"]);
  const count = pick([3, 3, 3, 3, 3, 3, 3, 3, 2, 4]);
  const parts = Array.from({ length: count }, (_, at) => {
    if (kind === "odd" && next() < 0.35) return odd();
    if (at === has_hue[name] && next() < 0.8) return next() < 0.5 ? angle() : number();
    if (kind === "number") return number();
    if (kind === "percent") return percent();
    return next() < 0.5 ? number() : percent();
  });
  const has_commas = next() < 0.45;
  const alpha = pick(["", "", number, percent, odd]);
  const last = alpha === "" ? "" : (has_commas ? pick([", ", ", ", ", ", " / "]) : pick([" / ", " / ", "/", ", "])) + alpha();
  list.push(`${name}(${parts.join(has_commas ? pick([", ", ",", " , "]) : " ")}${last})`);
}
const browser = await launch();
const page = await browser.newPage();
await page.setContent("<!doctype html><style>@property --x { syntax: '<color>'; inherits: false; initial-value: rgb(1 2 3 / 0.25) }</style><style id=own></style><p id=p>");
const got = await page.evaluate((list) => {
  const [own, p] = [document.getElementById("own"), document.getElementById("p")];
  const none = getComputedStyle(p).getPropertyValue("--x");
  return list.map((value) => {
    own.textContent = `#p { --x: ${value} }`;
    const now = getComputedStyle(p).getPropertyValue("--x");
    return now === none ? "-" : now;
  });
}, list);
console.log(list.map((value, i) => `${value}\t${got[i]}`).join("\n"));
await browser.close();
