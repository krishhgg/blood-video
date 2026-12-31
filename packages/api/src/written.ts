// What an element shows once the project has written to it through a ref. React only writes what changed between two of its own renders, so
// a write stays until React or the project writes the same name again. Recorded with react-dom in Chrome: test/observed-refs.json.
import { attributeOf, type Content, cssName, hasId, sharedList, styleText } from "./style.ts";
import { whenTaken } from "./short-forms.ts";

/** For each list of names, whether a name can stay in its place when it is set. The lists are shared, so there are few of them. */
const settled = new WeakMap<readonly string[], boolean[]>();
function mayStay(names: readonly string[], at: number): boolean {
  let known = settled.get(names);
  if (known === undefined) settled.set(names, (known = []));
  return (known[at] ??= names.every((other, index) => index <= at || (whenTaken(other, names[at]!) === "stays" && whenTaken(names[at]!, other) === "stays")));
}
/**
 * What is set counts more than all that was set before. So it goes last, unless nothing after it sets the same thing. Of a short form and one
 * of its parts, the later write counts, as in a browser.
 */
export function withStyle(content: Content, name: string, text: string): Content {
  const { names, values } = content.style;
  const at = names.indexOf(name);
  if (at !== -1 && mayStay(names, at)) {
    if (values[at] === text) return content;
    const changed = values.slice();
    changed[at] = text;
    return withTexts(content, { names, values: changed }, text);
  }
  const others = (list: readonly string[]) => (at === -1 ? list : list.filter((_, index) => index !== at));
  return withTexts(content, { names: sharedList([...others(names), name]), values: [...others(values), text] }, text);
}
const withTexts = ({ className, attributes, problems, mayHaveId }: Content, style: Content["style"], text: string): Content => ({ className, style, attributes, problems, mayHaveId: mayHaveId || hasId(text), written: null });
/** Null if a browser would leave a part of another short form, which has no text here. */
export function withoutStyle(content: Content, taken: string): Content | null {
  const { names, values } = content.style;
  const after = names.map((name) => whenTaken(taken, name));
  if (after.includes("breaks")) return null;
  if (!after.includes("goes")) return content;
  const left = (list: readonly string[]) => list.filter((_, at) => after[at] === "stays");
  return { ...content, written: null, style: { names: sharedList(left(names)), values: left(values) } };
}
export function withAttribute(content: Content, name: string, text: string | null): Content {
  if (name === "class") return { ...content, className: text ?? "", mayHaveId: content.mayHaveId || hasId(text ?? "") };
  if (text === null ? !content.attributes.has(name) : content.attributes.get(name) === text) return content;
  const attributes = new Map(content.attributes);
  if (text === null) attributes.delete(name);
  else attributes.set(name, text);
  return { ...content, attributes, mayHaveId: content.mayHaveId || (text !== null && hasId(text)) };
}

type Values = Record<string, unknown>;
const has = (of: Values, key: string) => Object.hasOwn(of, key);
/** The keys whose values differ, as React compares them: first those that are gone. */
function changedKeys(before: Values, after: Values): string[] {
  if (before === after) return [];
  return [...Object.keys(before).filter((key) => !has(after, key)), ...Object.keys(after).filter((key) => before[key] !== after[key])];
}
const isNothing = (value: unknown) => value === null || value === undefined || typeof value === "boolean" || (typeof value !== "number" && String(value).trim() === "");

/**
 * Puts what changed between two renders of React into what is shown. `own` is what the new props say. `breaks` is told the name of a style
 * that cannot be taken away, because another short form covers it.
 */
export function withChanges(shown: Content, before: Values, after: Values, own: Content, breaks: (name: string) => void): Content {
  let content = shown;
  const [styleBefore, styleAfter] = [before["style"] ?? {}, after["style"] ?? {}] as [Values, Values];
  for (const key of changedKeys(styleBefore, styleAfter)) {
    if (key === "") continue;
    const { name } = cssName(key);
    const text = styleText(key, styleAfter[key], null, null);
    if (text !== null) content = withStyle(content, name, text);
    // A browser ignores NaN and !important here, and keeps what was there. `own` has the report.
    else if (isNothing(styleAfter[key])) {
      const less = withoutStyle(content, name);
      if (less === null) breaks(name);
      else content = less;
    }
  }
  for (const key of changedKeys(before, after)) {
    if (key === "className" || key === "class") content = withAttribute(content, "class", own.className);
    else {
      const name = attributeOf(key);
      if (name !== null) content = withAttribute(content, name, own.attributes.get(name) ?? null);
    }
  }
  return content.problems === own.problems ? content : { ...content, problems: own.problems };
}
/**
 * The attributes that React writes between two renders, in its order: first what is gone, then the others as they stand in the new props. Each
 * style is a write of its own. Taking away what is not there is none, and neither is a style that stays as it is.
 */
export function writtenNames(shown: Content, before: Values, after: Values, own: Content): string[] {
  const names: string[] = [];
  let content = shown;
  for (const key of changedKeys(before, after)) {
    if (key === "style") {
      const [styleBefore, styleAfter] = [before[key] ?? {}, after[key] ?? {}] as [Values, Values];
      for (const part of changedKeys(styleBefore, styleAfter)) {
        const text = part === "" ? null : styleText(part, styleAfter[part], null, null);
        const { name } = cssName(part);
        const next = text !== null ? withStyle(content, name, text) : isNothing(styleAfter[part]) ? withoutStyle(content, name) : content;
        if (next !== content) names.push("style");
        content = next ?? content;
      }
      continue;
    }
    const name = key === "className" ? "class" : attributeOf(key);
    if (name === null) continue;
    const isGone = after[key] === null || after[key] === undefined || (name !== "class" && !own.attributes.has(name));
    const wasThere = name === "class" ? shown.className !== "" || (before[key] ?? null) !== null : shown.attributes.has(name);
    if (!isGone || wasThere) names.push(name);
  }
  return names;
}
/** React shows an element again by writing the `display` of its props. */
export function shownAgain(content: Content, own: Content): Content {
  const at = own.style.names.indexOf("display");
  return at === -1 ? (withoutStyle(content, "display") ?? content) : withStyle(content, "display", own.style.values[at]!);
}
