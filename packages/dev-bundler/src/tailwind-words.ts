// The words of a file that could be classes of Tailwind 4. Tailwind has its own way to find them, in a native program that we do
// not use. Here a word too many is only a rule that nothing uses, and one too few is a style that is missing. So every place
// where a word can begin and every place where it can end count, and Tailwind then drops what is no class.

const BEGINS = /[\w@!*\-[(]/;
const WORD = /[\w-]/;
/** What a class can have outside of brackets, such as md:hover:w-1/2, mt-1.5, !flex, @lg:p-[3px]/50. A word may also end before each of these. */
const JOINS = /[:/.%@!*#,&~=>+|]/;
/** A picture or font in base64. The class after it may have no space before it. */
const DATA = /[\w+/]{400,}/g;
const LONGEST = 1000;
/** The most parts that a class can have, with a sign or a bracket between them. */
const MOST_PARTS = 24;

/** The place after the bracket that closes the one at `start`, or -1. Spaces cannot be in a class. */
function closing(text: string, start: number, end: number): number {
  const open: string[] = [];
  let quote = "";
  for (let at = start; at < end; at++) {
    const one = text[at]!;
    if (one === "\\") at += 1;
    else if (quote !== "") quote = one === quote ? "" : quote;
    else if (one === '"' || one === "'" || one === "`") quote = one;
    else if (one === "[" || one === "(" || one === "{") open.push(one === "[" ? "]" : one === "(" ? ")" : "}");
    else if (one === "]" || one === ")" || one === "}") {
      // One that closes nothing is only a sign.
      if (open.at(-1) !== one) continue;
      open.pop();
      if (open.length === 0) return at + 1;
    }
  }
  return -1;
}

/**
 * Not in the middle of a word. After "\\n" and other such signs in a text, the next letter begins one. In some texts without
 * spaces Tailwind begins at the second letter, so that counts too.
 */
const canBegin = (text: string, from: number, at: number) =>
  at === from || !WORD.test(text[at]!) || !/[a-z0-9-]/.test(text[at - 1]!) || (at > from + 1 && !WORD.test(text[at - 2]!));

/** The name of a variable can have any letter, and signs after a backslash. */
const VARIABLE = /--(?:[\w-]|[^\0-\x7f]|\\\S)+/g;

export function addWords(text: string, words: Set<string>): void {
  for (const [variable] of text.matchAll(VARIABLE)) words.add(variable);
  text = text.replace(DATA, (data) => " ".repeat(data.length));
  for (const { 0: { length }, index: from } of text.matchAll(/\S+/g)) {
    const end = from + length;
    const closed = new Map<number, number>();
    for (let start = from; start < end; start++) {
      if (!BEGINS.test(text[start]!) || !canBegin(text, from, start)) continue;
      const last = Math.min(end, start + LONGEST);
      let at = start;
      let parts = 1;
      while (at < last && parts <= MOST_PARTS) {
        const one = text[at]!;
        if (WORD.test(one)) at += 1;
        else if (one === "[" || one === "(") {
          if (at > start) words.add(text.slice(start, at));
          if (!closed.has(at)) closed.set(at, closing(text, at, Math.min(end, at + LONGEST)));
          const next = closed.get(at)!;
          if (next === -1) break;
          at = next;
          parts += 1;
          words.add(text.slice(start, at));
        } else if (JOINS.test(one)) {
          if (at > start) words.add(text.slice(start, at));
          at += 1;
          parts += 1;
        } else break;
      }
      if (at > start) words.add(text.slice(start, at));
    }
  }
}
