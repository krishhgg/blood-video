// interpolateColors(). "Recorded" is a value in test/observed-colors.json, "docs" is https://www.remotion.dev/docs/interpolate-colors, and
// "CSS" is https://www.w3.org/TR/css-color-4/, where the conversions and their numbers come from.
import { interpolate, type InterpolateOptions } from "./interpolate.ts";

type Three = [number, number, number];
/** Red, green and blue as whole numbers up to 255. So is alpha, as recorded: 0.5 comes back as 0.502. */
type Color = readonly [red: number, green: number, blue: number, alpha: number];

// CSS, named colors.
const NAMES =
  "aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000000 " +
  "blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00 " +
  "chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b darkcyan 008b8b " +
  "darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f " +
  "darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b " +
  "darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise 00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff " +
  "dimgray 696969 dimgrey 696969 dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff " +
  "gainsboro dcdcdc ghostwhite f8f8ff gold ffd700 goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 " +
  "honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 " +
  "lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 " +
  "lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa " +
  "lightslategray 778899 lightslategrey 778899 lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32 linen faf0e6 " +
  "magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 mediumpurple 9370db " +
  "mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585 " +
  "midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6 olive 808000 " +
  "olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee " +
  "palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 " +
  "rebeccapurple 663399 red ff0000 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 " +
  "seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 " +
  "snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 " +
  "violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32";
const named = new Map<string, string>();
{
  const words = NAMES.split(" ");
  for (let i = 0; i < words.length; i += 2) named.set(words[i]!, `#${words[i + 1]!}`);
}

const within = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const byte = (share: number) => Math.floor(within(share, 0, 1) * 255 + 0.5);
const times = (rows: readonly Three[], [a, b, c]: Three): Three => rows.map(([x, y, z]) => x * a + y * b + z * c) as Three;

/** CSS, HSL to sRGB. Hue in degrees, the others from 0 to 1. */
function fromHsl([hue, saturation, lightness]: Three): Three {
  const reach = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + (((hue % 360) + 360) % 360) / 30) % 12;
    return lightness - reach * within(Math.min(k - 3, 9 - k), -1, 1);
  };
  return [channel(0), channel(8), channel(4)];
}
/**
 * HSL as CSS Color 3 had it in 2018, https://www.w3.org/TR/2018/REC-css-color-3-20180619/#hsl-color, 4.2.4. The current page has the formula of
 * fromHsl(). Both differ only in the last digit of a fraction, which counts where a channel lies between two whole numbers. Recorded with 4.0.552:
 * of 20,000 hsl() colours near such places these steps get 16 wrong, and fromHsl() 2,170. hwb() keeps fromHsl(), because CSS defines it with that.
 */
function fromHslInSteps([hue, s, l]: Three): Three {
  const h = (((hue % 360) + 360) % 360) / 360;
  const m2 = l <= 0.5 ? l * (s + 1) : l + s - l * s;
  const m1 = l * 2 - m2;
  const channel = (at: number) => {
    const part = at < 0 ? at + 1 : at > 1 ? at - 1 : at;
    if (part * 6 < 1) return m1 + (m2 - m1) * part * 6;
    if (part * 2 < 1) return m2;
    return part * 3 < 2 ? m1 + (m2 - m1) * (2 / 3 - part) * 6 : m1;
  };
  return [channel(h + 1 / 3), channel(h), channel(h - 1 / 3)];
}
/** CSS, HWB to sRGB. */
function fromHwb([hue, white, black]: Three): Three {
  if (white + black >= 1) return [white / (white + black), white / (white + black), white / (white + black)];
  return fromHsl([hue, 1, 0.5]).map((value) => value * (1 - white - black) + white) as Three;
}
/** CSS: light seen in D65, to sRGB. A colour that sRGB does not have is cut off in each channel, as recorded. */
function fromXyz(light: Three): Three {
  const linear = times([[12831 / 3959, -329 / 214, -1974 / 3959], [-851781 / 878810, 1648619 / 878810, 36519 / 878810], [705 / 12673, -2585 / 12673, 705 / 667]], light);
  return linear.map((value) => (value > 0.0031308 ? 1.055 * Math.pow(value, 1 / 2.4) - 0.055 : 12.92 * value)) as Three;
}
/**
 * CSS, Lab to XYZ, but with the white of sRGB itself, D65. Recorded: CSS takes D50 as the white of Lab and then moves the light to D65, and
 * Remotion's numbers are those without that step. Greys are the same either way.
 */
function fromLab([lightness, a, b]: Three): Three {
  const y = (lightness + 16) / 116;
  const light = [y + a / 500, y, y - b / 200].map((f) => (f * f * f > 216 / 24389 ? f * f * f : (116 * f - 16) / (24389 / 27))) as Three;
  // CSS: the chromaticity of D65 is 0.3127 and 0.3290.
  return fromXyz([light[0] * (0.3127 / 0.329), light[1], light[2] * ((1 - 0.3127 - 0.329) / 0.329)]);
}
/** CSS, Oklab to XYZ. */
function fromOklab(lab: Three): Three {
  const roots = times([[1, 0.3963377773761749, 0.2158037573099136], [1, -0.1055613458156586, -0.0638541728258133], [1, -0.0894841775298119, -1.2914855480194092]], lab);
  return fromXyz(times([[1.2268798758459243, -0.5578149944602171, 0.2813910456659647], [-0.0405757452148008, 1.112286803280317, -0.0717110580655164], [-0.0763729366746601, -0.4214933324022432, 1.5869240198367816]], roots.map((value) => value * value * value) as Three));
}
/** Recorded: a chroma below 0 counts, and points the other way. */
function flat([lightness, chroma, hue]: Three): Three {
  const angle = (hue * Math.PI) / 180;
  return [lightness, chroma * Math.cos(angle), chroma * Math.sin(angle)];
}

const NUMBER = "[-+]?(?:\\d+\\.?\\d*|\\.\\d+)";
const COMMA = "\\s*,\\s*";
const old = (name: string, ...parts: string[]) => new RegExp(`^${name}\\(\\s*${parts.join(COMMA)}\\s*\\)$`);
const [ANY, SHARE] = [`(${NUMBER})`, `(${NUMBER})%`];
/** Recorded: only these forms with commas. CSS has more, and Remotion refuses them. */
const RGB = [old("rgb", ANY, ANY, ANY), old("rgba", ANY, ANY, ANY, ANY)];
const HSL = [old("hsl", ANY, SHARE, SHARE), old("hsla", ANY, SHARE, SHARE, ANY)];
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const MODERN = new RegExp(`^(hwb|lab|lch|oklab|oklch)\\(\\s*(\\S+)\\s+(\\S+)\\s+([^\\s/]+)\\s*(?:/\\s*(\\S+?)\\s*)?\\)$`);
const VALUE = new RegExp(`^(${NUMBER})(%|deg|grad|rad|turn)?$`);
/** Docs: these units. CSS: how many degrees they are. */
const DEGREES: Record<string, number> = { deg: 1, grad: 0.9, rad: 180 / Math.PI, turn: 360 };

/** `full` is what 100% stands for. Null allows only a percentage, which becomes a share of 1. "hue" is an angle. */
function amount(text: string, full: number | null | "hue"): number {
  if (text === "none") return 0; // CSS: as a missing part.
  const [, digits, unit] = VALUE.exec(text) ?? [];
  if (digits !== undefined) {
    const value = Number(digits);
    if (full === "hue" && unit !== "%") return value * DEGREES[unit ?? "deg"]!;
    if (full !== "hue" && unit === "%") return (value / 100) * (full ?? 1);
    if (full !== "hue" && full !== null && unit === undefined) return value;
  }
  return NaN;
}

const SPACES: Record<string, { full: Parameters<typeof amount>[1][]; read: (parts: Three) => Three }> = {
  hwb: { full: ["hue", null, null], read: fromHwb },
  lab: { full: [100, 125, 125], read: fromLab }, // CSS: what 100% means in each of these.
  lch: { full: [100, 150, "hue"], read: (parts) => fromLab(flat(parts)) },
  oklab: { full: [1, 0.4, 0.4], read: fromOklab },
  oklch: { full: [1, 0.4, "hue"], read: (parts) => fromOklab(flat(parts)) },
};

function parse(text: string): Color | null {
  const hex = named.get(text) ?? (text === "transparent" ? "#0000" : text);
  if (HEX.test(hex)) {
    const digits = hex.length < 6 ? [...hex.slice(1)].map((digit) => digit + digit) : hex.slice(1).match(/../g)!;
    const [red, green, blue, alpha = 255] = digits.map((pair) => parseInt(pair, 16));
    return [red!, green!, blue!, alpha];
  }
  const numbers = (patterns: RegExp[]) => patterns.map((pattern) => pattern.exec(text)).find((found) => found)?.slice(1).map(Number);
  const color = ([red, green, blue]: Three, alpha = 1): Color => [byte(red), byte(green), byte(blue), byte(alpha)];
  const rgb = numbers(RGB);
  if (rgb) return color([rgb[0]! / 255, rgb[1]! / 255, rgb[2]! / 255], rgb[3]);
  const hsl = numbers(HSL);
  if (hsl) return color(fromHslInSteps([hsl[0]!, within(hsl[1]! / 100, 0, 1), within(hsl[2]! / 100, 0, 1)]), hsl[3]);
  const [, name, a, b, c, alpha = "1"] = MODERN.exec(text) ?? [];
  if (name === undefined) return null;
  const { full, read } = SPACES[name]!;
  const parts = [a!, b!, c!].map((part, index) => amount(part, full[index]!)) as Three;
  const opacity = amount(alpha, 1);
  return [...parts, opacity].some(Number.isNaN) ? null : color(read(parts), opacity);
}

/** A film uses few colours, but many times. A list of its own for each frame must not grow for ever. */
const seen = new Map<string, Color>();
function colorOf(text: unknown): Color {
  if (typeof text !== "string") throw new TypeError(`interpolateColors() needs colours as text, but got ${String(text)}`);
  let color = seen.get(text);
  if (color === undefined) {
    const parsed = parse(text);
    if (parsed === null) throw new Error(`interpolateColors() cannot read the colour ${JSON.stringify(text)}`);
    if (seen.size >= 1000) seen.clear();
    seen.set(text, (color = parsed));
  }
  return color;
}

export type InterpolateColorsOptions = Pick<InterpolateOptions, "easing" | "posterize">;

export function interpolateColors(input: number, inputRange: readonly number[], outputRange: readonly string[], { easing, posterize }: InterpolateColorsOptions = {}): string {
  const colors = outputRange.map(colorOf);
  if (inputRange.length > 1 && Number.isNaN(input)) throw new TypeError("interpolateColors() needs a number as its input, but got NaN");
  const options: InterpolateOptions = { extrapolateLeft: "clamp", extrapolateRight: "clamp" }; // Recorded: always.
  if (easing !== undefined) options.easing = easing;
  if (posterize !== undefined) options.posterize = posterize;
  const channel = (index: 0 | 1 | 2) => interpolate(input, inputRange, colors.map((color) => color[index]), options);
  // Recorded: an easing that goes past its ends can give numbers below 0 or above 255. CSS cuts them off where the colour is used.
  const whole = (index: 0 | 1 | 2) => Math.floor(channel(index) + 0.5);
  // Recorded: alpha has at most three digits, and each end is divided by 255 before the mixing. It shows where a value lies between two
  // thousandths. Of 56,028 calls of versions 4.0.550 and 4.0.552, dividing afterwards got 1,596 wrong, and this none.
  const alpha = interpolate(input, inputRange, colors.map((color) => color[3] / 255), options);
  return `rgba(${whole(0)}, ${whole(1)}, ${whole(2)}, ${Number(alpha.toFixed(3))})`;
}
