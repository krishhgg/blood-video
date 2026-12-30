// Which texts zColor() of @remotion/zod-types takes. "Recorded" is version 4.0.550, in test/observed-zod-types.json.
import { named } from "./colors.ts";

const NUMBER = "[-+]?(?:\\d*\\.)?\\d+";
const old = (name: string, ...parts: string[]) => `${name}\\(\\s*${parts.map((unit) => NUMBER + unit).join("\\s*,\\s*")}\\s*\\)`;
// Recorded: any of the units of CSS, in any place, also where CSS does not allow it.
const PART = `(?:none|${NUMBER}(?:%|deg|grad|rad|turn)?)`;
/** Recorded: such a colour can be anywhere in the text, so "rgb(1,2,3);" is fine, and what is around it does not matter. */
const FUNCTION = new RegExp(
  [
    old("rgb", "", "", ""),
    old("rgba", "", "", "", ""),
    old("hsl", "", "%", "%"),
    old("hsla", "", "%", "%", ""),
    `(?:hwb|lab|lch|oklab|oklch)\\(\\s*${PART}\\s+${PART}\\s+${PART}\\s*(?:/\\s*${PART}\\s*)?\\)`,
  ].join("|"),
);
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export const isColor = (text: string): boolean => named.has(text) || text === "transparent" || HEX.test(text) || FUNCTION.test(text);
