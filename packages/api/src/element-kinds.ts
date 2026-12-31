// The classes that say what an element is: Node, Element, HTMLElement and SVGElement. Packages ask `x instanceof HTMLElement` before they move
// something. Only if the time follows the video; otherwise nothing takes writes, and the names stay missing.
// Who inherits from whom: https://dom.spec.whatwg.org/#node, #element, https://html.spec.whatwg.org/multipage/dom.html#htmlelement and
// https://svgwg.org/svg2-draft/types.html#InterfaceSVGElement. EventTarget and the class of each tag, such as HTMLDivElement, are not here.
// What Chrome answers is in test/fixtures/kinds/questions.mjs.
import { animate } from "./animation.ts";
import { addPagePart, pagePartName } from "./environment.ts";
import { timeFollowsVideo } from "./host.ts";
import { refuse } from "./problem.ts";

type Kind = { readonly prototype: object };

/** https://dom.spec.whatwg.org/#interface-node */
const KINDS_OF_NODES = `ELEMENT ATTRIBUTE TEXT CDATA_SECTION ENTITY_REFERENCE ENTITY PROCESSING_INSTRUCTION COMMENT DOCUMENT DOCUMENT_TYPE DOCUMENT_FRAGMENT NOTATION`;
const POSITIONS = `DISCONNECTED PRECEDING FOLLOWING CONTAINS CONTAINED_BY IMPLEMENTATION_SPECIFIC`;
/** On the class and on its prototype, beside what every object has. Nobody can change them: https://webidl.spec.whatwg.org/#js-constants */
const CONSTANTS: PropertyDescriptorMap = Object.fromEntries(
  [...KINDS_OF_NODES.split(" ").map((name, at) => [`${name}_NODE`, at + 1] as const), ...POSITIONS.split(" ").map((name, at) => [`DOCUMENT_POSITION_${name}`, 2 ** at] as const)].map(([name, value]) => [name, { value, enumerable: true }]),
);

/** Every name that is not known is reported, also if code only asks whether it is there: a browser has most names that somebody asks for. */
function told(name: string, target: object, own: readonly string[], hasInstance?: (value: unknown) => boolean): object {
  const report = (part: string) => refuse("browserGlobal", part, "this part of the browser is not supported", "Use the element of a ref.");
  // A promise that resolves with the object asks for `then`, and JSON.stringify() for `toJSON`. No browser has them here.
  const isKnown = (part: string | symbol) => typeof part === "symbol" || own.includes(part) || part in CONSTANTS || part === "then" || part === "toJSON";
  const partOf = (part: string | symbol) => `${name}.${String(part)}`;
  const made = new Proxy(target, {
    get: (_, part, receiver) => (part === Symbol.hasInstance && hasInstance ? hasInstance : isKnown(part) ? (Reflect.get(target, part, receiver) as unknown) : report(partOf(part))),
    has: (_, part) => (isKnown(part) ? Reflect.has(target, part) : report(partOf(part))),
    getOwnPropertyDescriptor: (_, part) => (isKnown(part) ? Reflect.getOwnPropertyDescriptor(target, part) : report(partOf(part))),
    set: (_, part) => report(`${partOf(part)} =`),
    defineProperty: (_, part) => report(`${partOf(part)} =`),
    deleteProperty: (_, part) => report(`delete ${partOf(part)}`),
    // Of a class there is nothing else to list, and of a prototype a browser has much more.
    ownKeys: () => (hasInstance ? Reflect.ownKeys(target) : report(`the list of what is in ${name}`)),
    setPrototypeOf: () => report(`Object.setPrototypeOf() on ${name}`),
    preventExtensions: () => report(`Object.freeze(), Object.seal() or Object.preventExtensions() on ${name}`),
  });
  addPagePart(made, name);
  return made;
}

const isOrdinaryOne = Function.prototype[Symbol.hasInstance];
/** The page has two nodes that are behind no ref. `document` is no element, and <html> is one of HTML. */
function isNodeOfPage(value: unknown, kind: string): boolean {
  const name = pagePartName(value);
  return name === "document" ? kind === "Node" : name === "document.documentElement" && kind !== "SVGElement";
}

/** On the prototype of an element. `motion` looks whether it is there. */
const OF_ELEMENTS = ["animate"];

/** `own` is what this class adds to its prototype. */
function kind(name: string, parent: Kind | null, own: PropertyDescriptorMap = {}): Kind {
  // In a browser too, nobody can make one: https://html.spec.whatwg.org/multipage/dom.html#html-element-constructors
  const target = {
    [name]: function () {
      throw new TypeError("Illegal constructor");
    },
  }[name]!;
  const constants = parent === null ? CONSTANTS : {};
  Object.defineProperties(target, constants);
  if (parent !== null) Object.setPrototypeOf(target, parent);
  function hasInstance(this: unknown, value: unknown): boolean {
    return isOrdinaryOne.call(this as CallableFunction, value) || (this === made && isNodeOfPage(value, name));
  }
  const made: object = told(name, target, ["prototype", ...Object.getOwnPropertyNames(Function.prototype)], hasInstance);
  const parts = Object.create(parent?.prototype ?? Object.prototype, { ...constants, ...own, constructor: { value: made, writable: true, configurable: true } }) as object;
  Object.defineProperty(target, "prototype", { value: told(`${name}.prototype`, parts, parent === null ? [] : OF_ELEMENTS), writable: false });
  return made as Kind;
}
const Node = kind("Node", null);
/** `element.animate()`. Packages look for it in the prototype, and use that of the element. */
export function animateElement(this: unknown, keyframes: unknown, options?: unknown): object {
  return animate(this, keyframes, options);
}
const Element = kind("Element", Node, { animate: { value: animateElement } });
const HTMLElement = kind("HTMLElement", Element);
const SVGElement = kind("SVGElement", Element);

/** What an element behind a ref inherits from. */
export const kindOf = (isSvg: boolean): Kind => (isSvg ? SVGElement : HTMLElement);

if (timeFollowsVideo) {
  for (const [name, value] of Object.entries({ Node, Element, HTMLElement, SVGElement })) Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
}
