// The classes that say what an element is: Node, Element, HTMLElement and SVGElement. Packages ask `x instanceof HTMLElement` before they move
// something. Only if the time follows the video; otherwise nothing takes writes, and the names stay missing.
// Who inherits from whom: https://dom.spec.whatwg.org/#node, #element, https://html.spec.whatwg.org/multipage/dom.html#htmlelement and
// https://svgwg.org/svg2-draft/types.html#InterfaceSVGElement. The class of each tag, such as HTMLDivElement, is in tag-classes.ts.
// What Chrome answers is in test/fixtures/kinds/questions.mjs.
import { addPagePart, tellOffscreen } from "./environment.ts";
import { timeFollowsVideo } from "./host.ts";
import { classNamed, classString, declared, hasName, isMadeAs, madeAs, parentOf } from "./kinds.ts";
import { isListClass } from "./lists.ts";
import { missingFunction } from "./missing-function.ts";
import { refuse } from "./problem.ts";
import { parentOfClass } from "./tag-classes.ts";

const FIX = "If a package asks for it, look for an option of the package that works without a browser. In your own code, use the element of a ref.";
type Kind = { readonly prototype: object };

/** https://dom.spec.whatwg.org/#interface-node */
const KINDS_OF_NODES = `ELEMENT ATTRIBUTE TEXT CDATA_SECTION ENTITY_REFERENCE ENTITY PROCESSING_INSTRUCTION COMMENT DOCUMENT DOCUMENT_TYPE DOCUMENT_FRAGMENT NOTATION`;
const POSITIONS = `DISCONNECTED PRECEDING FOLLOWING CONTAINS CONTAINED_BY IMPLEMENTATION_SPECIFIC`;
/** On the class and on its prototype, beside what every object has. Nobody can change them: https://webidl.spec.whatwg.org/#js-constants */
const CONSTANTS: PropertyDescriptorMap = Object.fromEntries(
  [...KINDS_OF_NODES.split(" ").map((name, at) => [`${name}_NODE`, at + 1] as const), ...POSITIONS.split(" ").map((name, at) => [`DOCUMENT_POSITION_${name}`, 2 ** at] as const)].map(([name, value]) => [name, { value, enumerable: true }]),
);

const report = (part: string) => refuse("browserGlobal", part, "this part of the browser is not supported", FIX);
/** The traps of a class and of a prototype against changes. In a browser they would reach every element. */
const fixed = (name: string, list: () => (string | symbol)[]): ProxyHandler<object> => ({
  set: (_, part) => report(`${name}.${String(part)} =`),
  defineProperty: (_, part) => report(`${name}.${String(part)} =`),
  deleteProperty: (_, part) => report(`delete ${name}.${String(part)}`),
  ownKeys: list,
  setPrototypeOf: () => report(`Object.setPrototypeOf() on ${name}`),
  preventExtensions: () => report(`Object.freeze(), Object.seal() or Object.preventExtensions() on ${name}`),
});

const prototypes = new Map<string, object>();
/**
 * The prototype of a class of elements. Packages look there while they load, and most never use what they find. So a look gives what it gives in a
 * browser: a method is there, and to call it is reported with its name. To read an attribute from a prototype is an error in a browser too.
 * https://webidl.spec.whatwg.org/#interface-prototype-object
 */
export function prototypeOfClass(name: string, own: object | null = null): object {
  const before = prototypes.get(name);
  if (before !== undefined) return before;
  const parent = parentOf(name);
  const above = parent === null ? Object.prototype : prototypeOfClass(parent);
  const target = Object.create(above, { ...(name === "Node" ? CONSTANTS : {}), ...classString(name), ...(isListClass(name) ? { [Symbol.iterator]: { value: Array.prototype.values, writable: true, configurable: true } } : {}) }) as object;
  const constructorOf = () => own ?? classNamed(name) ?? report(`${name}.prototype.constructor`);
  const method = (by: string, part: string) => missingFunction(`${by}.prototype.${part}`, "this part of the browser is not supported", FIX);
  const made = new Proxy(target, {
    ...fixed(`${name}.prototype`, () => report(`the list of what is in ${name}.prototype`)),
    get(_, part, receiver) {
      if (part === "constructor") return constructorOf();
      if (typeof part === "symbol" || part in CONSTANTS) return Reflect.get(target, part, receiver) as unknown;
      const found = declared(name, part);
      if (found === null) return Reflect.get(Object.prototype, part, receiver) as unknown;
      if (part === "transferControlToOffscreen") return tellOffscreen();
      return found.mark === "()" ? method(found.by, part) : report(`${found.by}.prototype.${part}`);
    },
    has: (_, part) => (typeof part === "symbol" ? Reflect.has(target, part) : hasName(name, part)),
    getOwnPropertyDescriptor(_, part) {
      if (part === "constructor") return { value: constructorOf(), writable: true, enumerable: false, configurable: true };
      if (typeof part === "symbol" || Object.hasOwn(target, part)) return Reflect.getOwnPropertyDescriptor(target, part);
      const found = declared(name, part);
      if (found === null || found.by !== name) return undefined;
      const use = () => report(`${name}.prototype.${part}`);
      if (found.mark === "#") return use();
      if (found.mark === "()") return { value: method(name, part), writable: true, enumerable: true, configurable: true };
      return { get: use, ...(found.mark === "=" ? { set: use } : {}), enumerable: true, configurable: true };
    },
  });
  addPagePart(made);
  if (parent !== null) madeAs(made, parent);
  prototypes.set(name, made);
  return made;
}

const isOrdinaryOne = Function.prototype[Symbol.hasInstance];

function kind(name: string, parent: Kind | null): Kind {
  // In a browser too, nobody can make one: https://html.spec.whatwg.org/multipage/dom.html#html-element-constructors
  const target = {
    [name]: function () {
      throw new TypeError("Illegal constructor");
    },
  }[name]!;
  if (parent === null) Object.defineProperties(target, CONSTANTS);
  else Object.setPrototypeOf(target, parent);
  function hasInstance(this: unknown, value: unknown): boolean {
    // The nodes of the page are behind no ref: `document`, <html> and <body>.
    return isOrdinaryOne.call(this as CallableFunction, value) || (this === made && isMadeAs(value, name) === true);
  }
  // A browser has no other names here than the constants, as recorded: NO_MORE_NAMES in the same file.
  const made: object = new Proxy(target, {
    ...fixed(name, () => Reflect.ownKeys(target)),
    get: (_, part, receiver) => (part === Symbol.hasInstance ? hasInstance : (Reflect.get(target, part, receiver) as unknown)),
  });
  addPagePart(made);
  Object.defineProperty(target, "prototype", { value: prototypeOfClass(name, made), writable: false });
  return made as Kind;
}
const Node = kind("Node", null);
const Element = kind("Element", Node);
const HTMLElement = kind("HTMLElement", Element);
const SVGElement = kind("SVGElement", Element);

/** What an element behind a ref inherits from. `name` is the class of its tag, if that is known. */
export const prototypeFor = (name: string | null, isSvg: boolean): object => (name === null ? (isSvg ? SVGElement : HTMLElement).prototype : prototypeOfClass(name));
/** What `X.prototype` gives for a class of elements, or null if X is none. */
export const prototypeOfElements = (name: string): object | null => (parentOfClass(name) === null ? null : prototypeOfClass(name));

if (timeFollowsVideo) {
  for (const [name, value] of Object.entries({ Node, Element, HTMLElement, SVGElement })) Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
}
