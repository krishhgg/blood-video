// Functions that every browser has, but a plain JavaScript engine does not. They do the simple cases exactly, and refuse the others.
import { refuse } from "./problem.ts";

/** https://html.spec.whatwg.org/multipage/structured-data.html#dom-structuredclone, for what JSON could hold, undefined, bigints and loops. */
export function structuredClone(value: unknown): unknown {
  const copies = new Map<object, object>();
  const copy = (one: unknown): unknown => {
    if (typeof one === "function" || typeof one === "symbol") return refuseClone(`a ${typeof one}`);
    if (typeof one !== "object" || one === null) return one;
    const known = copies.get(one);
    if (known) return known;
    const prototype: unknown = Object.getPrototypeOf(one);
    const isList = Array.isArray(one);
    if (prototype !== (isList ? Array.prototype : Object.prototype) && (isList || prototype !== null)) return refuseClone("an object of a class");
    const made: object = isList ? new Array(one.length) : {};
    copies.set(one, made);
    for (const name of Object.keys(one)) Object.defineProperty(made, name, { value: copy((one as Record<string, unknown>)[name]), writable: true, enumerable: true, configurable: true });
    return made;
  };
  return copy(value);
}
const refuseClone = (what: string) => refuse("browserGlobal", `structuredClone() of ${what}`, "only plain objects, lists and simple values can be copied here", "Copy it yourself.");

/** Codes that have a newer form, from Unicode's CLDR 48 as Node 26.15.1 has it. Which form is right can depend on the rest of the code. */
const RENAMED = {
  language: "bh in iw ji jw mo sh tl tw".split(" "),
  region: "AN BU CS CT DD DY FQ FX HV JT MI NH NQ NT PC PU PZ QU RH SU TP UK VD WK YD YU ZR".split(" "),
};
/** https://tc39.es/ecma402/#sec-intl.getcanonicallocales, for codes such as "en", "zh-Hant" and "pt-BR". */
export function getCanonicalLocales(locales?: unknown): string[] {
  if (locales === undefined) return [];
  const found = new Set<string>();
  for (const code of Array.isArray(locales) ? (locales as unknown[]) : [locales]) {
    const [, language, script, region] = (typeof code === "string" && /^([a-z]{2})(?:-(Latn|Cyrl|Hans|Hant|Arab))?(?:-([a-z]{2}))?$/i.exec(code)) || [];
    if (!language || RENAMED.language.includes(language.toLowerCase()) || (region && RENAMED.region.includes(region.toUpperCase()))) {
      refuse("browserGlobal", `Intl.getCanonicalLocales(${typeof code === "string" ? `"${code}"` : typeof code})`, "only simple language codes are supported", 'Use a code such as "en" or "pt-BR".');
    }
    found.add([language.toLowerCase(), ...(script ? [script[0]!.toUpperCase() + script.slice(1).toLowerCase()] : []), ...(region ? [region.toUpperCase()] : [])].join("-"));
  }
  return [...found];
}
