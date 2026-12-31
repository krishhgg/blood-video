// Texts that stand for a value. JSON.stringify asks every object and array for toJSON, also one that a project has put on
// Array.prototype or Object.prototype, and then different values could get the same text. That would mix up styles, fonts or compositions.
const { getPrototypeOf, hasOwn, keys, prototype: objects } = Object;
const { isArray, prototype: arrays } = Array;
const { parse, stringify } = JSON;

/** Whether arrays and plain objects have no toJSON but their own. */
const noneAdded = () => getPrototypeOf(arrays) === objects && !hasOwn(arrays, "toJSON") && !hasOwn(objects, "toJSON");

/** Different lists have different texts. */
export function listKey(texts: readonly string[]): string {
  let key = "";
  for (let i = 0; i < texts.length; i++) key += `${texts[i]!.length} ${texts[i]!}`;
  return key;
}

/** The JSON of a value that was made from JSON. */
export function jsonOf(value: unknown): string {
  // The props go through this in every frame, and stringify is several times faster.
  if (typeof value !== "object" || value === null || noneAdded()) return stringify(value);
  let text = "";
  if (isArray(value)) {
    for (let i = 0; i < value.length; i++) text += `${i === 0 ? "" : ","}${jsonOf(value[i])}`;
    return `[${text}]`;
  }
  const names = keys(value);
  for (let i = 0; i < names.length; i++) text += `${i === 0 ? "" : ","}${stringify(names[i])}:${jsonOf((value as Record<string, unknown>)[names[i]!])}`;
  return `{${text}}`;
}

/** The JSON text of an object, in the form that jsonOf() gives, so that two can be compared. Any other text is an error of the host. */
export function objectText(text: unknown, what: string): string {
  let value: unknown = null;
  try {
    if (typeof text === "string") value = parse(text);
  } catch {
    // Not JSON.
  }
  if (typeof value !== "object" || value === null || isArray(value)) throw new TypeError(`${what} must be the JSON text of an object`);
  return jsonOf(value);
}
