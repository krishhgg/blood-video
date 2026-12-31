// What we expect a browser to answer about exceptions and about the objects of the page, written down before the first run of record-page.mjs.

/** https://webidl.spec.whatwg.org/#idl-DOMException: [name of the constant, value], in the order of the standard. */
export const EXCEPTION_CONSTANTS = `INDEX_SIZE DOMSTRING_SIZE HIERARCHY_REQUEST WRONG_DOCUMENT INVALID_CHARACTER NO_DATA_ALLOWED NO_MODIFICATION_ALLOWED NOT_FOUND NOT_SUPPORTED INUSE_ATTRIBUTE
INVALID_STATE SYNTAX INVALID_MODIFICATION NAMESPACE INVALID_ACCESS VALIDATION TYPE_MISMATCH SECURITY NETWORK ABORT URL_MISMATCH QUOTA_EXCEEDED TIMEOUT INVALID_NODE_TYPE DATA_CLONE`.split(/\s+/).map((name, at) => [`${name}_ERR`, at + 1]);
/** #dfn-error-names-table: the number that `code` gives, and 0 for a name without one. */
export const CODES = { IndexSizeError: 1, HierarchyRequestError: 3, WrongDocumentError: 4, InvalidCharacterError: 5, NoModificationAllowedError: 7, NotFoundError: 8, NotSupportedError: 9, InUseAttributeError: 10, InvalidStateError: 11, SyntaxError: 12, InvalidModificationError: 13, NamespaceError: 14, InvalidAccessError: 15, TypeMismatchError: 17, SecurityError: 18, NetworkError: 19, AbortError: 20, URLMismatchError: 21, TimeoutError: 23, InvalidNodeTypeError: 24, DataCloneError: 25, EncodingError: 0, NotReadableError: 0, UnknownError: 0, DataError: 0, NotAllowedError: 0, Own: 0 };
const look = (error) => `((e) => [e instanceof DOMException, e instanceof Error, e.constructor === DOMException, e.name, e.code, e.code === e.ABORT_ERR, Object.prototype.toString.call(e), String(e).startsWith(e.name + ": ")])(${error})`;
const said = (name, code) => [true, true, true, name, code, code === 20, "[object DOMException]", true];
const caught = (code) => `(() => { try { ${code}; } catch (error) { return error; } })()`;
export const EXCEPTIONS = [
  [look("AbortSignal.abort().reason"), said("AbortError", 20)],
  [look("(() => { const c = new AbortController(); c.abort(); return c.signal.reason; })()"), said("AbortError", 20)],
  [look(caught("AbortSignal.abort().throwIfAborted()")), said("AbortError", 20)],
  [look(caught("document.body.removeChild(document.createElement('div'))")), said("NotFoundError", 8)],
  [look(caught("document.createElement('div').classList.add('')")), said("SyntaxError", 12)],
  [look(caught("document.createElement('div').classList.add('a b')")), said("InvalidCharacterError", 5)],
  [look("new DOMException('a', 'AbortError')"), said("AbortError", 20)],
  [look("structuredClone(new DOMException('a', 'AbortError'))"), said("AbortError", 20)],
  ["Object.entries(DOMException)", EXCEPTION_CONSTANTS],
  [`${JSON.stringify(EXCEPTION_CONSTANTS)}.every(([name, value]) => DOMException.prototype[name] === value && new DOMException()[name] === value)`, true],
  [`${JSON.stringify(Object.keys(CODES))}.map((name) => new DOMException("", name).code)`, Object.values(CODES)],
  ["((e) => [e.message, e.name, e.code, String(e), Object.keys(e)])(new DOMException())", ["", "Error", 0, "Error", []]],
  ["((e) => [e.message, e.name, String(e)])(new DOMException(5, 'Own'))", ["5", "Own", "Own: 5"]],
  // Only read, in strict code.
  ["['name', 'message', 'code'].map((name) => { try { new DOMException()[name] = 1; } catch (error) { return error.name; } })", ["TypeError", "TypeError", "TypeError"]],
  ["(() => { try { DOMException('a'); } catch (error) { return error.name; } })()", "TypeError"],
  ["[Object.getPrototypeOf(DOMException.prototype) === Error.prototype, DOMException.name, DOMException.length, typeof DOMException]", [true, "DOMException", 0, "function"]],
  ["[new Error('a'), {}, null, document].some((value) => value instanceof DOMException)", false],
];

const WINDOW = "https://html.spec.whatwg.org/multipage/";
/**
 * [how to get it, the classes that it is one of, with its own first, where they are defined]. The recorder also writes down every name that it has.
 * What is in the list of names of a class is there with `in`, and what is not is undefined.
 */
export const OBJECTS = {
  document: ["document", "HTMLDocument Document Node EventTarget", "https://dom.spec.whatwg.org/#interface-document"],
  html: ["document.documentElement", "HTMLHtmlElement HTMLElement Element Node EventTarget", `${WINDOW}semantics.html#the-html-element`],
  body: ["document.body", "HTMLBodyElement HTMLElement Element Node EventTarget", `${WINDOW}sections.html#the-body-element`],
  fonts: ["document.fonts", "FontFaceSet EventTarget", "https://drafts.csswg.org/css-font-loading/#FontFaceSet-interface"],
  classList: ["document.documentElement.classList", "DOMTokenList", "https://dom.spec.whatwg.org/#interface-domtokenlist"],
  ownClassList: ["document.createElement('div').classList", "DOMTokenList", "https://dom.spec.whatwg.org/#interface-domtokenlist"],
  childNodes: ["document.childNodes", "NodeList", "https://dom.spec.whatwg.org/#interface-nodelist"],
  found: ["document.querySelectorAll('b')", "NodeList", "https://dom.spec.whatwg.org/#interface-nodelist"],
  media: ["matchMedia('(min-width: 6px)')", "MediaQueryList EventTarget", "https://drafts.csswg.org/cssom-view/#mediaquerylist"],
  crypto: ["crypto", "Crypto", "https://w3c.github.io/webcrypto/#crypto-interface"],
  performance: ["performance", "Performance EventTarget", "https://w3c.github.io/hr-time/#sec-performance"],
  face: ["new FontFace('A', 'url(/a.woff2)')", "FontFace", "https://drafts.csswg.org/css-font-loading/#fontface-interface"],
  path: ["new Path2D()", "Path2D", `${WINDOW}canvas.html#path2d`],
  context: ["document.createElement('canvas').getContext('2d')", "CanvasRenderingContext2D", `${WINDOW}canvas.html#canvasrenderingcontext2d`],
  offscreen: ["new OffscreenCanvas(5, 5)", "OffscreenCanvas EventTarget", `${WINDOW}canvas.html#offscreencanvas`],
  offscreenContext: ["new OffscreenCanvas(5, 5).getContext('2d')", "OffscreenCanvasRenderingContext2D", `${WINDOW}canvas.html#offscreencanvasrenderingcontext2d`],
  bitmap: ["((c) => { c.getContext('2d'); return c.transferToImageBitmap(); })(new OffscreenCanvas(5, 5))", "ImageBitmap", `${WINDOW}imagebitmap-and-animations.html#imagebitmap`],
  style: ["document.createElement('div').style", "CSSStyleDeclaration", "https://drafts.csswg.org/cssom/#the-cssstyledeclaration-interface"],
  navigator: ["navigator", "Navigator", `${WINDOW}system-state.html#navigator`],
  abort: ["((c) => { let heard; c.signal.onabort = (event) => (heard = event); c.abort(); return heard; })(new AbortController())", "Event", "https://dom.spec.whatwg.org/#interface-event"],
  signal: ["new AbortController().signal", "AbortSignal EventTarget", "https://dom.spec.whatwg.org/#interface-AbortSignal"],
  port: ["new MessageChannel().port1", "MessagePort EventTarget", `${WINDOW}web-messaging.html#messageport`],
  cue: ["new VTTCue(0, 1, 'a')", "VTTCue TextTrackCue EventTarget", "https://w3c.github.io/webvtt/#the-vttcue-interface"],
  mutation: ["new MutationObserver(() => {})", "MutationObserver WebKitMutationObserver", "https://dom.spec.whatwg.org/#interface-mutationobserver"],
  intersection: ["new IntersectionObserver(() => {})", "IntersectionObserver", "https://w3c.github.io/IntersectionObserver/#intersection-observer-interface"],
  resize: ["new ResizeObserver(() => {})", "ResizeObserver", "https://drafts.csswg.org/resize-observer/#resize-observer-interface"],
  controller: ["new AbortController()", "AbortController", "https://dom.spec.whatwg.org/#interface-abortcontroller"],
  channel: ["new MessageChannel()", "MessageChannel", `${WINDOW}web-messaging.html#messagechannel`],
  signalPrototype: ["AbortSignal.prototype", "EventTarget", "https://dom.spec.whatwg.org/#interface-AbortSignal"],
  offscreenPrototype: ["OffscreenCanvas.prototype", "EventTarget", `${WINDOW}canvas.html#offscreencanvas`],
  canvasPrototype: ["HTMLCanvasElement.prototype", "HTMLElement Element Node EventTarget", `${WINDOW}canvas.html#htmlcanvaselement`],
};
/** None of the objects is one of these. */
export const NOT_THESE = "HTMLDivElement SVGElement Worker Window DOMException Text Blob".split(" ");
/** Some names that every one of us would look for. true: it is there. false: it is not, in a page of our reference browser on a computer. */
export const NAMES_IN = {
  document: { fonts: true, startViewTransition: true, all: true, ontouchstart: false, attachEvent: false },
  html: { animate: true, closest: true, requestFullscreen: true, style: true, popover: true, ontouchstart: false, doScroll: false, webkitRequestFullScreen: true, mozRequestFullScreen: false, constructor: true, nope: false },
  body: { animate: true, onresize: true, nope: false },
  fonts: { ready: true, check: true, onloadingdone: true, nope: false },
  media: { onchange: true, addListener: true, nope: false },
  crypto: { subtle: true, randomUUID: true, webkitSubtle: false },
  performance: { now: true, timeOrigin: true, memory: true, mark: true, webkitNow: false },
  face: { display: true, ascentOverride: true, family: true, nope: false },
  abort: { defaultPrevented: true, composedPath: true, detail: false },
  path: { arc: true, addPath: true, nope: false },
  classList: { supports: true, length: true, nope: false },
};

/**
 * What packages ask of a prototype while they load, before they know whether they need it: https://webidl.spec.whatwg.org/#js-operations,
 * #js-attributes and #interface-prototype-object. A method is a function there, and an attribute is a pair of functions in the class that
 * declares it. Written down before the recording, as all of this.
 */
const describe = (object, name) => `((d) => d && [typeof d.value, typeof d.get, typeof d.set, d.writable ?? null, d.enumerable, d.configurable])(Object.getOwnPropertyDescriptor(${object}, ${JSON.stringify(name)})) ?? null`;
const METHOD = ["function", "undefined", "undefined", true, true, true];
const [WRITABLE, READ_ONLY] = [["undefined", "function", "function", null, true, true], ["undefined", "function", "undefined", null, true, true]];
const made = (tag, isSvg = false) => (isSvg ? `document.createElementNS("http://www.w3.org/2000/svg", "${tag}")` : `document.createElement("${tag}")`);
const prototypeOf = (tag, isSvg) => `Object.getPrototypeOf(${made(tag, isSvg)})`;
export const PROTOTYPES = [
  ["['closest' in Element.prototype, 'inert' in HTMLElement.prototype, 'inert' in SVGElement.prototype, 'matches' in HTMLDivElement.prototype, 'animate' in SVGPathElement.prototype, 'nope' in Element.prototype]", [true, true, false, true, true, false]],
  ["['matches', 'closest', 'webkitMatchesSelector', 'msMatchesSelector', 'mozMatchesSelector', 'oMatchesSelector'].map((name) => typeof Element.prototype[name])", ["function", "function", "function", "undefined", "undefined", "undefined"]],
  ["[HTMLElement.prototype.matches === Element.prototype.matches, Element.prototype.matches === Element.prototype.matches, Element.prototype.closest.name, HTMLElement.prototype.focus === SVGElement.prototype.focus]", [true, true, "closest", false]],
  ["['matches', 'title', 'contains', 'constructor'].map((name) => [Node, Element, HTMLElement, HTMLDivElement].map((kind) => Number(Object.hasOwn(kind.prototype, name))).join(''))", ["0100", "0010", "1000", "1111"]],
  [describe("Element.prototype", "matches"), METHOD],
  [describe("HTMLElement.prototype", "matches"), null],
  [describe("HTMLElement.prototype", "title"), WRITABLE],
  [describe("HTMLInputElement.prototype", "value"), WRITABLE],
  [describe("Node.prototype", "parentNode"), READ_ONLY],
  // An attribute of SVG gives an object, which is changed and never replaced: https://svgwg.org/svg2-draft/types.html#InterfaceSVGAnimatedLength
  [describe(prototypeOf("linearGradient", true), "x1"), READ_ONLY],
  [describe(prototypeOf("line", true), "x1"), READ_ONLY],
  [describe(prototypeOf("path", true), "x1"), null],
  [describe(prototypeOf("div"), "title"), null],
  [describe(prototypeOf("div"), "align"), WRITABLE],
  [`[${prototypeOf("div")} === HTMLDivElement.prototype, ${prototypeOf("rect", true)} === SVGRectElement.prototype, Object.getPrototypeOf(SVGRectElement.prototype) === SVGGeometryElement.prototype, Object.getPrototypeOf(HTMLDivElement.prototype) === HTMLElement.prototype]`, [true, true, true, true]],
  ["[Object.getPrototypeOf(document.body) === HTMLBodyElement.prototype, Object.getPrototypeOf(document.documentElement) === HTMLHtmlElement.prototype]", [true, true]],
  ["[HTMLDivElement.prototype.constructor === HTMLDivElement, Object.prototype.toString.call(HTMLDivElement.prototype), Object.prototype.toString.call(Element.prototype)]", [true, "[object HTMLDivElement]", "[object Element]"]],
  ["[HTMLDivElement.prototype instanceof HTMLElement, HTMLDivElement.prototype instanceof HTMLDivElement, Element.prototype instanceof Node]", [true, false, true]],
  ["[Element.nope, 'nope' in Element, typeof HTMLElement.observedAttributes]", [null, false, "undefined"]],
  // Of an element itself.
  [`((e) => ['popover', 'inert', 'closest', 'disabled', 'x1', 'ontouchstart', 'nope', 'align'].map((name) => name in e))(${made("div")})`, [true, true, true, false, false, false, false, true]],
  [`((e) => ['disabled', 'form', 'align'].map((name) => name in e))(${made("button")})`, [true, true, false]],
  [`((e) => ['x1', 'gradientUnits', 'inert', 'dataset', 'ownerSVGElement'].map((name) => name in e))(${made("linearGradient", true)})`, [true, true, false, true, true]],
  [`((e) => [e.nope, e._mine, e.disabled, e.onfoo].map((value) => value === undefined))(${made("div")})`, [true, true, true, true]],
];
