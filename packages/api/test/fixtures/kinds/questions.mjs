// What we expect a browser to answer about Node, Element, HTMLElement and SVGElement, written down before the first run of record.mjs.
// Rules: https://dom.spec.whatwg.org/#interface-node, https://webidl.spec.whatwg.org/#js-constants and
// https://svgwg.org/svg2-draft/types.html#__svg__SVGElement__ownerSVGElement

/** [name, value], in the order of the standard. */
export const CONSTANTS = [
  ["ELEMENT_NODE", 1], ["ATTRIBUTE_NODE", 2], ["TEXT_NODE", 3], ["CDATA_SECTION_NODE", 4], ["ENTITY_REFERENCE_NODE", 5], ["ENTITY_NODE", 6], ["PROCESSING_INSTRUCTION_NODE", 7],
  ["COMMENT_NODE", 8], ["DOCUMENT_NODE", 9], ["DOCUMENT_TYPE_NODE", 10], ["DOCUMENT_FRAGMENT_NODE", 11], ["NOTATION_NODE", 12],
  ["DOCUMENT_POSITION_DISCONNECTED", 1], ["DOCUMENT_POSITION_PRECEDING", 2], ["DOCUMENT_POSITION_FOLLOWING", 4], ["DOCUMENT_POSITION_CONTAINS", 8], ["DOCUMENT_POSITION_CONTAINED_BY", 16],
  ["DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC", 32],
];
const NAMES = CONSTANTS.map(([name]) => name);
/** Of the classes and the page. Our tests ask the same. */
export const QUESTIONS = [
  ["Object.entries(Node)", CONSTANTS],
  ["Object.entries(Element).concat(Object.entries(HTMLElement), Object.entries(SVGElement))", []],
  [`${JSON.stringify(NAMES)}.map((name) => [Node, Element, HTMLElement, SVGElement].every((one) => one[name] === Node[name] && one.prototype[name] === Node[name] && name in one && name in one.prototype))`, NAMES.map(() => true)],
  ["Object.getOwnPropertyDescriptor(Node, 'TEXT_NODE')", { value: 3, writable: false, enumerable: true, configurable: false }],
  ["Object.getOwnPropertyDescriptor(Node.prototype, 'TEXT_NODE')", { value: 3, writable: false, enumerable: true, configurable: false }],
  ["[Object.hasOwn(Element, 'TEXT_NODE'), typeof Node, Node.name, SVGElement.name, Node.length]", [false, "function", "Node", "SVGElement", 0]],
  ["[HTMLElement.prototype.constructor === HTMLElement, Object.getPrototypeOf(HTMLElement) === Element, Object.getPrototypeOf(HTMLElement.prototype) === Element.prototype]", [true, true, true]],
  ["[document, document.documentElement, document.fonts, {}, null, 1].map((one) => [Node, Element, HTMLElement, SVGElement].map((kind) => Number(one instanceof kind)).join(''))", ["1000", "1110", "0000", "0000", "0000", "0000"]],
  ["document.documentElement instanceof class extends HTMLElement {}", false],
];
/** Only for a browser: no class has a name of its own besides the constants and what every class has. So we may say that any other one is missing. */
export const NO_MORE_NAMES = `[Node, Element, HTMLElement, SVGElement].map((one) => Object.getOwnPropertyNames(one).filter((name) => !${JSON.stringify([...NAMES, "length", "name", "prototype", "arguments", "caller"])}.includes(name)))`;

/** ownerSVGElement of each element with an id, as the id of what it gives. An element of HTML ends what is one picture. */
export const TREE = ["svg", "outer", [["g", "group", [["svg", "nested", [["path", "deep"]]]]], ["foreignObject", "foreign", [["svg", "direct", [["path", "inDirect"]]], ["div", "html", [["svg", "own", [["g", "inOwn"]]]]]]]]];
export const OWNERS = { outer: null, group: "outer", nested: "outer", deep: "nested", foreign: "outer", direct: null, inDirect: "direct", html: undefined, own: null, inOwn: "own" };
