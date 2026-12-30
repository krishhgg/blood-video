// The classes that say what an element is: Node, Element, HTMLElement and SVGElement. Packages ask `x instanceof HTMLElement` before they move
// something. Only if the time follows the video; otherwise nothing takes writes, and the names stay missing.
// Who inherits from whom: https://dom.spec.whatwg.org/#node, #element, https://html.spec.whatwg.org/multipage/dom.html#htmlelement and
// https://svgwg.org/svg2-draft/types.html#InterfaceSVGElement. EventTarget and the class of each tag, such as HTMLDivElement, are not here.
import { animate } from "./animation.ts";
import { only } from "./environment.ts";
import { timeFollowsVideo } from "./host.ts";

type Kind = { readonly prototype: object };

function kind(name: string, parent: Kind | null, own: PropertyDescriptorMap = {}): Kind {
  // In a browser too, nobody can make one: https://html.spec.whatwg.org/multipage/dom.html#html-element-constructors
  const made = {
    [name]: function () {
      throw new TypeError("Illegal constructor");
    },
  }[name]!;
  const parts = Object.create(parent?.prototype ?? null, { constructor: { value: made }, ...own }) as object;
  // Whoever takes a method from here, to call or to replace it, is told, instead of getting undefined.
  Object.defineProperty(made, "prototype", { value: only(`${name}.prototype`, parts, "this part of the browser is not supported", "Use the element of a ref."), writable: false });
  if (parent !== null) Object.setPrototypeOf(made, parent);
  return Object.freeze(made) as unknown as Kind;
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
