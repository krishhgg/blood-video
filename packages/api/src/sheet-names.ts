// Which elements a style sheet may give a value for a property. This does not say which value: only the renderer knows the cascade. It is
// asked before getComputedStyle() says that a property has its first value, so "no" has to be certain, and "may be" can be wrong.
// Tokens and rules: https://drafts.csswg.org/css-syntax-3/. Selectors: https://drafts.csswg.org/selectors-4/. Nesting:
// https://drafts.csswg.org/css-nesting-1/. Conditions such as @media are taken as true.
import { trimmed } from "./css-text.ts";

/** What an element must have, at least. Everything else that a selector asks for is taken as true. */
export interface Need {
  tag: string | null;
  classes: readonly string[];
  /** For its ::before or ::after, and not for the element. */
  isPseudo: boolean;
}
type Needs = readonly Need[];
const ANY: Needs = [{ tag: null, classes: [], isPseudo: false }];

const TOKEN = /\/\*[^]*?(?:\*\/|$)|"(?:\\[^]|[^"\\\n])*"?|'(?:\\[^]|[^'\\\n])*'?|url\([\t\n\f\r ]*(?!["'\t\n\f\r ])(?:\\[^]|[^)\\])*\)?|\\(?:[\da-f]{1,6}(?:\r\n|[\t\n\f\r ])?|[^])|[^]/gi;
/** An escaped sign must not be read as one of CSS, so it gets a place of its own. Letters and digits stay what they are. */
const apart = (sign: string): string => (/^[\w-]$/.test(sign) || sign >= "\x80" ? sign : String.fromCharCode(0xe000 + sign.charCodeAt(0)));
function unescaped(token: string): string {
  const hex = /^\\([\da-f]{1,6})/i.exec(token)?.[1];
  if (hex === undefined) return apart(token.slice(1));
  const code = Number.parseInt(hex, 16);
  return code === 0 || code > 0x10ffff || (code >= 0xd800 && code < 0xe000) ? "\ufffd" : apart(String.fromCodePoint(code));
}

/** Splits at signs that are in no bracket. */
function split(text: string, at: RegExp): string[] {
  const parts = [""];
  let depth = 0;
  for (const sign of text) {
    if (depth === 0 && at.test(sign)) parts.push("");
    else parts[parts.length - 1] += sign;
    if (sign === "(" || sign === "[") depth++;
    else if (sign === ")" || sign === "]") depth--;
  }
  return parts;
}
const withoutBrackets = (text: string): string => {
  let [out, depth] = ["", 0];
  for (const sign of text) {
    if (sign === "(" || sign === "[") depth++;
    else if (sign === ")" || sign === "]") depth--;
    else if (depth === 0) out += sign;
  }
  return out;
};
/** There is no mouse and no keyboard while a video is made. */
const NEVER = /:(?:hover|focus|active|focus-within|focus-visible)(?![\w-])/i;
/** A shadow root, which no project makes here, and what only Firefox has. */
const NOT_OURS = /:host(?![\w-])|:-moz-/i;
/** <html>. No element of a project has this tag, but the page itself can be asked for too. */
const ROOT = /:root(?![\w-])/i;
const BEFORE_OR_AFTER = /::?(?:before|after)$/i;
const PSEUDO_ELEMENT = /::|:(?:before|after|first-line|first-letter)(?![\w-])/i;

function needsOf(selectors: string, around: Needs): Needs {
  return split(selectors, /,/).flatMap((selector) => {
    if (NEVER.test(withoutBrackets(selector))) return [];
    const last = withoutBrackets(split(trimmed(selector), /[\t\n\f\r >+~]/).at(-1)!);
    const isPseudo = BEFORE_OR_AFTER.test(last);
    if (NOT_OURS.test(last) || (PSEUDO_ELEMENT.test(last) && !isPseudo)) return [];
    const classes = [...last.matchAll(/\.([\w\-\x80-\uffff]+)/g)].map(([, name]) => name!);
    const tag = ROOT.test(last) ? "html" : last.includes("|") ? null : (/^[a-z][\w-]*/i.exec(last)?.[0].toLowerCase() ?? null);
    return last.includes("&") ? around.map((outer) => ({ tag: tag ?? outer.tag, classes: [...outer.classes, ...classes], isPseudo: isPseudo || outer.isPseudo })) : [{ tag, classes, isPseudo }];
  });
}

/** What is told while a sheet is read. */
interface Reader {
  /** The text has no comments, and each string in it is empty. */
  declaration(name: string, text: string, needs: Needs, inKeyframes: boolean): void;
  selector?(text: string, around: Needs): void;
}
/** Goes through a sheet. True if it loads another one, and nobody here knows what is in that. */
export function readSheet(css: string, see: Reader): boolean {
  let loadsMore = false;
  type Block = { needs: Needs; inKeyframes: boolean };
  const open: Block[] = [{ needs: [], inKeyframes: false }];
  let [text, depth] = ["", 0];
  const endOfPart = () => {
    const inside = trimmed(text);
    if (/^@import(?![\w-])/i.test(inside)) loadsMore = true;
    const name = /^([\w-]+)[\t\n\f\r ]*:/.exec(inside)?.[1]?.toLowerCase();
    const { needs, inKeyframes } = open.at(-1)!;
    if (name !== undefined) see.declaration(name, text.slice(text.indexOf(":") + 1), needs, inKeyframes);
    text = "";
  };
  for (const [token] of css.matchAll(TOKEN)) {
    if (token.startsWith("/*")) text += " ";
    else if (token.startsWith("\\")) text += unescaped(token);
    else if (token.length > 1 || token === '"' || token === "'") text += '""';
    else if (token === "{") {
      const { needs, inKeyframes } = open.at(-1)!;
      const rule = /^@([\w-]+)/.exec(trimmed(text))?.[1]?.toLowerCase();
      if (rule === undefined && !inKeyframes) see.selector?.(text, needs);
      if (rule === undefined) open.push({ needs: inKeyframes ? [] : needsOf(text, needs), inKeyframes });
      // A declaration directly in @scope is for its root.
      else open.push({ needs: rule === "scope" ? ANY : needs, inKeyframes: inKeyframes || /^(?:-\w+-)?keyframes$/.test(rule) });
      [text, depth] = ["", 0];
    } else if (token === "}") {
      endOfPart();
      depth = 0;
      if (open.length > 1) open.pop();
    } else if (token === ";" && depth === 0) endOfPart();
    else {
      if (token === "(" || token === "[") depth++;
      else if (token === ")" || token === "]") depth = Math.max(0, depth - 1);
      text += token;
    }
  }
  endOfPart();
  return loadsMore;
}

export class SheetNames {
  readonly #rules = new Map<string, Need[]>();
  /** What an animation in the sheet changes. */
  readonly #moved = new Set<string>();
  readonly #loadsMore: boolean;

  /** Only the given names are kept. */
  constructor(css: string, watched: readonly string[]) {
    const names = new Set(watched);
    this.#loadsMore = readSheet(css, {
      declaration: (name, _, needs, inKeyframes) => {
        // getComputedStyle() is only answered for elements.
        if (names.has(name)) this.#add(name, needs.filter(({ isPseudo }) => !isPseudo), inKeyframes);
      },
    });
  }
  #add(name: string, needs: Needs, inKeyframes: boolean): void {
    if (inKeyframes) return void this.#moved.add(name);
    const known = this.#rules.get(name);
    if (known === undefined) this.#rules.set(name, [...needs]);
    else known.push(...needs);
  }

  /** Whether a rule may give an element with this tag and this class text a value for the property. */
  mayGive(name: string, tag: string, className: string): boolean {
    if (this.#loadsMore) return true;
    const rules = this.#rules.get(name);
    if (rules === undefined) return false;
    const own = new Set(className.split(/[\t\n\f\r ]+/).map((one) => [...one].map(apart).join("")));
    return rules.some((need) => (need.tag === null || need.tag === tag.toLowerCase()) && need.classes.every((one) => own.has(one)));
  }
  /** Whether an animation of the sheet changes the property. */
  mayMove(name: string): boolean {
    return this.#loadsMore || this.#moved.has(name);
  }
}
