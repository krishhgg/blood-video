// window.matchMedia(). The answers are those that Remotion 4.0.550 gave on Linux x64: no pointer that can hover, a light page, no wish for less motion.
// On macOS it said that there is a mouse. That depends on the machine, so we take one of the two.

import { SPACE, trimmed } from "./css-text.ts";
import type { Size } from "./environment.ts";

/**
 * Of the features that are not about the size. Any other value is refused. "" is the feature without a value. Recorded: reduce, dark, hover, fine
 * and coarse. The others follow, because they are what is left: https://drafts.csswg.org/mediaqueries-5/ lists the values of each feature.
 */
const FIXED: Record<string, Record<string, boolean>> = {
  "prefers-reduced-motion": { "": false, reduce: false, "no-preference": true },
  "prefers-color-scheme": { dark: false, light: true },
  hover: { "": false, hover: false, none: true },
  "any-hover": { "": false, hover: false, none: true },
  pointer: { "": false, fine: false, coarse: false, none: true },
  "any-pointer": { fine: false },
};

export interface Query {
  matches: (page: () => Size) => boolean;
  /** False if Remotion never sends `change` for it. It sends one in every frame for (min-width: 100px). Of the others, nobody has recorded it. */
  mayChange: boolean;
}
interface Part {
  feature: string;
  matches: (page: () => Size) => boolean;
}

const PART = new RegExp(String.raw`^\(${SPACE}*([a-z-]+)${SPACE}*(?::${SPACE}*([^()]+?)${SPACE}*)?\)$`);
const AND = new RegExp(`${SPACE}+and${SPACE}+`);
const SCREEN = new RegExp(`^(?:only${SPACE}+)?(?:screen|all)$`);

function partOf(text: string): Part | null {
  const [, feature, value = ""] = PART.exec(text) ?? [];
  if (feature === undefined) return null;
  if (Object.hasOwn(FIXED, feature)) {
    const answers = FIXED[feature]!;
    return Object.hasOwn(answers, value) ? { feature, matches: () => answers[value]! } : null;
  }
  // https://drafts.csswg.org/mediaqueries/#orientation: portrait if the height is not less than the width.
  if (feature === "orientation" && (value === "portrait" || value === "landscape")) return { feature, matches: (page) => page().height >= page().width === (value === "portrait") };
  const [, limit, side] = /^(min-|max-)?(width|height)$/.exec(feature) ?? [];
  const [, count, unit = ""] = /^(\d+(?:\.\d+)?|\.\d+)(px)?$/.exec(value) ?? [];
  if (side === undefined || count === undefined || (unit === "" && Number(count) !== 0)) return null;
  const wanted = Number(count);
  return {
    feature,
    matches(page) {
      const size = page()[side as "width" | "height"];
      return limit === "min-" ? size >= wanted : limit === "max-" ? size <= wanted : size === wanted;
    },
  };
}

/** Reads features in brackets, joined with "and", after "screen" or "all" if there is one, and lists of those. Null for anything else. */
export function readQuery(text: string): Query | null {
  const lists: Part[][] = [];
  for (const one of text.toLowerCase().split(",")) {
    const pieces = trimmed(one).split(AND);
    if (SCREEN.test(pieces[0]!)) pieces.shift();
    const parts = pieces.map(partOf);
    if (parts.some((part) => part === null)) return null;
    lists.push(parts as Part[]);
  }
  return {
    matches: (page) => lists.some((parts) => parts.every(({ matches }) => matches(page))),
    mayChange: lists.flat().some(({ feature }) => feature !== "prefers-reduced-motion"),
  };
}
