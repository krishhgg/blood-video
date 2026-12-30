// What we expect a browser to answer about `window`, written down before the first run of record.mjs.
// Rules: https://html.spec.whatwg.org/multipage/nav-history-apis.html#the-window-object and https://webidl.spec.whatwg.org/#Replaceable
export const QUESTIONS: [code: string, answer: unknown][] = [
  ["typeof window", "object"],
  // A page that is in no frame: each of these is the window itself.
  ["window === globalThis && window.window === window && self === window && frames === window && parent === window && top === window", true],
  ["Object.prototype.toString.call(window)", "[object Window]"],
  // Names that no browser has. Packages look for some of them, such as those of motion.
  ["['MotionCheckAppearSync', 'MotionHandoffAnimation', 'MotionCancelOptimisedAnimation', 'process', 'global', 'setImmediate', 'importScripts', 'jQuery'].filter((name) => name in window || window[name] !== undefined)", []],
  // What packages ask before they decide that this is a browser. Nothing is called here.
  ["[typeof window.fetch, typeof IntersectionObserver, typeof window.requestIdleCallback, typeof window.document.createElement, !!window.Worker]", ["function", "function", "function", "function", true]],
  ["fetch === window.fetch && typeof window.requestIdleCallback.bind(window) === 'function'", true],
  // Nothing in this list is one of those.
  ["[[], {}, null, () => {}].some((value) => value instanceof NodeList || value instanceof Worker || value instanceof Event)", false],
  ["[window, new AbortController().signal, document.createElement('div'), {}].map((value) => value instanceof EventTarget)", [true, true, true, false]],
  ["[typeof window.CSS, typeof window.localStorage]", ["object", "object"]],
  // The page is exactly as large as its window, and nothing in it is larger, as in a render. So it cannot be scrolled.
  // https://drafts.csswg.org/cssom-view/#dom-document-scrollingelement, #dom-element-scrollheight and #dom-element-clientheight, for the root.
  ["document.scrollingElement === document.documentElement", true],
  ["((page) => [page.scrollTop, page.scrollLeft, page.scrollWidth - innerWidth, page.scrollHeight - innerHeight, page.clientWidth - innerWidth, page.clientHeight - innerHeight])(document.scrollingElement)", [0, 0, 0, 0, 0, 0]],
  ["[scrollX, scrollY, pageXOffset, pageYOffset]", [0, 0, 0, 0]],
  // A variable of the page.
  ["(window.madeUp = 1, madeUp)", 1],
  ["(delete window.madeUp, typeof madeUp)", "undefined"],
  // [Replaceable]: writing makes it an ordinary property.
  ["(window.innerWidth = 5, innerWidth)", 5],
  ["(window.matchMedia = 'own', matchMedia)", "own"],
  // Read-only, in strict code. The page's script is strict.
  ["(() => { try { window.document = 1; } catch (error) { return error.name; } })()", "TypeError"],
  // Headless and without a touch screen.
  ["'ontouchstart' in window", false],
  ["'onresize' in window && window.onresize === null", true],
  // In the page, and after it was taken away with what is around it.
  ["((e, inside) => { e.append(inside); document.documentElement.append(e); const before = [inside.ownerDocument === document, inside.getRootNode() === document]; e.remove(); return [...before, inside.ownerDocument === document, inside.getRootNode() === e]; })(document.createElement('div'), document.createElement('p'))", [true, true, true, true]],
  ["[document.defaultView === window, 'defaultView' in document]", [true, true]],
];
/** https://dom.spec.whatwg.org/#aborting-ongoing-activities. Asked in the test of the writing API too. */
export const ABORTING: [code: string, answer: unknown][] = [
  ["(() => { const c = new AbortController(); return [c.signal.aborted, typeof c.signal.reason, c.signal === c.signal, c.signal instanceof AbortSignal, c.signal.onabort, String(c), String(c.signal)]; })()", [false, "undefined", true, true, null, "[object AbortController]", "[object AbortSignal]"]],
  ["(() => { const c = new AbortController(); const said = c.abort(); return [typeof said, c.signal.aborted, c.signal.reason.name, c.signal.reason.code]; })()", ["undefined", true, "AbortError", 20]],
  ["(() => { const c = new AbortController(); c.abort('why'); c.abort('again'); return c.signal.reason; })()", "why"],
  ["(() => { const c = new AbortController(); c.abort('why'); try { c.signal.throwIfAborted(); } catch (error) { return error; } })()", "why"],
  // In the order in which they were added, each one once, and onabort where it was set first.
  [`(() => {
    const c = new AbortController(); const heard = []; const twice = () => heard.push("twice"); const gone = () => heard.push("gone");
    c.signal.addEventListener("abort", twice); c.signal.addEventListener("abort", twice); c.signal.addEventListener("abort", gone); c.signal.removeEventListener("abort", gone);
    c.signal.onabort = (event) => heard.push([event.type, event.target === c.signal, event.currentTarget === c.signal, c.signal.aborted].join());
    c.signal.addEventListener("abort", { handleEvent() { heard.push("object"); } }); c.signal.addEventListener("other", () => heard.push("other")); c.signal.addEventListener("abort", null);
    c.abort(); c.abort(); return heard;
  })()`, ["twice", "abort,true,true,true", "object"]],
  // A listener goes away with the signal that it was added with. That happens before the event.
  [`(() => {
    const [a, b] = [new AbortController(), new AbortController()]; const heard = [];
    a.signal.addEventListener("abort", () => heard.push("own"), { signal: a.signal }); a.signal.addEventListener("abort", () => heard.push("other"), { signal: b.signal });
    a.signal.addEventListener("abort", () => b.abort()); a.signal.addEventListener("abort", () => heard.push("late"), { signal: b.signal }); a.abort();
    const c = new AbortController(); c.signal.addEventListener("abort", () => heard.push("never"), { signal: a.signal }); c.abort(); return heard;
  })()`, ["other"]],
  ["(() => { const s = AbortSignal.abort(5); return [s.aborted, s.reason]; })()", [true, 5]],
  ["['new AbortSignal()', 'AbortController()'].map((code) => { try { return (0, eval)(code); } catch (error) { return error.name; } })", ["TypeError", "TypeError"]],
  ["(() => { const c = new AbortController(); try { window.addEventListener('resize', () => {}, { signal: 1 }); } catch (error) { return error.name; } })()", "TypeError"],
];
const XHTML = "http://www.w3.org/1999/xhtml";
/** Elements that are in no page. https://dom.spec.whatwg.org/#dom-document-createelement and https://drafts.csswg.org/cssom/#dom-cssstyledeclaration-csstext */
export const DETACHED: [code: string, answer: unknown][] = [
  ["[document.createElement('div'), document.createElement('DIV'), document.createElement('my-part')].map((e) => [e.tagName, e instanceof HTMLElement])", [["DIV", true], ["DIV", true], ["MY-PART", true]]],
  [`[document.createElementNS('${XHTML}', 'p'), document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient')].map((e) => [e.tagName, e instanceof HTMLElement, e instanceof SVGElement])`, [["P", true, false], ["linearGradient", false, true]]],
  ["document.createElement('div') === document.createElement('div')", false],
  ["((e) => [e.style.opacity, e.getAttribute('id'), e.textContent])(document.createElement('div'))", ["", null, ""]],
  ["((s) => ['transform', 'perspective', 'transformOrigin', 'WebkitTransform', 'MozTransform', 'OTransform', 'msTransform', 'nope'].map((name) => name in s))(document.createElement('div').style)", [true, true, true, true, false, false, false, false]],
  ["((e) => { e.style.transform = 'translateX(5px)'; e.setAttribute('id', 'a'); e.textContent = 'x'; return [e.style.transform, e.getAttribute('id'), e.textContent]; })(document.createElement('div'))", ["translateX(5px)", "a", "x"]],
  // It takes the place of everything that was there.
  ["((s) => { s.left = '1px'; s.cssText = 'opacity: 0.5; TOP:5px;; width : 10px; --a: x;y'; return [s.left, s.opacity, s.top, s.width, s.getPropertyValue('--a')]; })(document.createElement('div').style)", ["", "0.5", "5px", "10px", "x"]],
  ["((s) => { s.cssText = 'opacity: 0.5'; s.cssText = ''; return s.opacity; })(document.createElement('div').style)", ""],
  ["((s) => { s.cssText = 'nope: 1; top: 5px; top: 6px'; return s.top; })(document.createElement('div').style)", "6px"],
  // https://dom.spec.whatwg.org/#dom-node-ownerdocument and #dom-node-getrootnode: outside of the page, the root is the topmost element.
  ["((e) => [e.ownerDocument === document, e.getRootNode() === e, e.getRootNode({ composed: true }) === e])(document.createElement('div'))", [true, true, true]],
  ["['', 'a b', '1a', '<p>'].map((name) => { try { document.createElement(name); } catch (error) { return error.name; } })", ["InvalidCharacterError", "InvalidCharacterError", "InvalidCharacterError", "InvalidCharacterError"]],
];
/**
 * An element that a script puts into <body>. Each answer takes it out again. https://dom.spec.whatwg.org/#dom-node-appendchild,
 * #concept-node-append (one that is there already moves to the end), #dom-childnode-remove and #dom-node-removechild
 */
export const IN_BODY: [code: string, answer: unknown][] = [
  ["((e) => { const given = document.body.appendChild(e) === e; e.remove(); return given; })(document.createElement('div'))", true],
  ["((e) => { e.setAttribute('id', 'box'); const before = document.getElementById('box'); document.body.appendChild(e); const found = document.getElementById('box') === e; e.remove(); return [before, found, document.getElementById('box')]; })(document.createElement('div'))", [null, true, null]],
  // The id can come later, and the element can come back.
  ["((e) => { document.body.appendChild(e); e.setAttribute('id', 'box'); const found = document.getElementById('box') === e; e.remove(); document.body.appendChild(e); const again = document.getElementById('box') === e; e.remove(); return [found, again]; })(document.createElement('div'))", [true, true]],
  // The first one with an id counts, and a second appendChild() moves an element behind the others.
  ["((a, b) => { for (const e of [a, b]) { e.setAttribute('id', 'box'); document.body.appendChild(e); } const first = document.getElementById('box') === a; document.body.appendChild(a); const then = document.getElementById('box') === b; a.remove(); b.remove(); return [first, then]; })(document.createElement('div'), document.createElement('div'))", [true, true]],
  ["((e) => { document.body.appendChild(e); const given = document.body.removeChild(e) === e; return [given, e.getRootNode() === e]; })(document.createElement('div'))", [true, true]],
  ["((e) => { const before = e.getRootNode() === e; document.body.appendChild(e); const inside = e.getRootNode() === document; e.remove(); return [before, inside, e.getRootNode() === e]; })(document.createElement('div'))", [true, true, true]],
  // An element that is nowhere: nothing happens.
  ["(document.createElement('div').remove(), 1)", 1],
  ["[null, undefined, 'a', {}].map((value) => { try { document.body.appendChild(value); } catch (error) { return error.name; } })", ["TypeError", "TypeError", "TypeError", "TypeError"]],
  ["((e) => { try { document.body.removeChild(e); } catch (error) { return error.name; } })(document.createElement('div'))", "NotFoundError"],
];

/**
 * A script of the page adds a listener for each of these three events to the window and to the document. What they hear, in order, as
 * event, target, currentTarget. https://html.spec.whatwg.org/multipage/parsing.html#the-end: the last two are sent at the window only.
 */
export const LOADING = ["DOMContentLoaded", "load", "pageshow"];
export const HEARD = ["DOMContentLoaded document document", "DOMContentLoaded document window", "load document window", "pageshow document window"];
