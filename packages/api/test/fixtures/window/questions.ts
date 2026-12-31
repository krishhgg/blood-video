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
  // Before the next two write to them.
  ["['matchMedia', 'innerWidth'].map((name) => Object.getOwnPropertyDescriptor(window, name)).map(({ value, get, set, ...more }) => [typeof value, typeof get, typeof set, more.writable ?? null, more.enumerable, more.configurable])", [["function", "undefined", "undefined", true, true, true], ["undefined", "function", "function", null, true, true]]],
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
  // What the window is one of. https://html.spec.whatwg.org/multipage/nav-history-apis.html#the-window-object
  ["[window instanceof Window, self instanceof Window, window instanceof EventTarget, window instanceof Object]", [true, true, true, true]],
  ["[document, {}, null, () => {}].some((value) => value instanceof Window)", false],
  ["[window.constructor === Window, window.constructor.name]", [true, "Window"]],
  // To describe a property is not to read it.
  ["(() => { let reads = 0; Object.defineProperty(window, 'lazy', { get: () => ++reads, configurable: true }); const { get, configurable } = Object.getOwnPropertyDescriptor(window, 'lazy'); return [reads, typeof get, configurable, window.lazy]; })()", [0, "function", true, 1]],
  ["['addEventListener', 'removeEventListener'].map((name) => [name in window, Object.hasOwn(window, name)])", [[true, false], [true, false]]],
  // https://html.spec.whatwg.org/multipage/canvas.html#dom-path2d-addpath takes a Path2D and nothing else.
  ["[document, {}, null, undefined, 'M0 0'].map((value) => { try { return typeof new Path2D().addPath(value); } catch (error) { return error.name; } })", ["TypeError", "TypeError", "TypeError", "TypeError", "TypeError"]],
  ["[typeof new Path2D().addPath(new Path2D()), new Path2D() instanceof Path2D, document instanceof Path2D]", ["undefined", true, false]],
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
/** https://encoding.spec.whatwg.org/. Asked in the test of the writing API too. Bytes are written as numbers, and a character that is lost is U+FFFD. */
export const CODING: [code: string, answer: unknown][] = [
  ["[[...new TextEncoder().encode('a\\u00e9\\u20ac\\u{1f600}')], new TextEncoder().encoding, new TextEncoder().encode().length]", [[97, 195, 169, 226, 130, 172, 240, 159, 152, 128], "utf-8", 0]],
  // Half of a pair, and what is no text.
  ["[[...new TextEncoder().encode('\\ud83d')], [...new TextEncoder().encode('\\ude00a')], [...new TextEncoder().encode(null)], new TextEncoder().encode(undefined).length]", [[239, 191, 189], [239, 191, 189, 97], [110, 117, 108, 108], 0]],
  // Only whole characters are written.
  ["((to) => [new TextEncoder().encodeInto('a\\u{1f600}b', to), [...to]])(new Uint8Array(4))", [{ read: 1, written: 1 }, [97, 0, 0, 0]]],
  ["((to) => [new TextEncoder().encodeInto('a\\u{1f600}b', to), [...to]])(new Uint8Array(6))", [{ read: 4, written: 6 }, [97, 240, 159, 152, 128, 98]]],
  ["['TextEncoder()', 'new TextEncoder().encodeInto(\"a\")', 'new TextEncoder().encodeInto(\"a\", [])', 'TextDecoder()', 'new TextDecoder().decode(\"a\")', 'new TextDecoder().decode(null)', 'new TextDecoder().decode([97])', 'new TextDecoder(\"utf-8\", 1)'].map((code) => { try { return (0, eval)(code); } catch (error) { return error.name; } })", Array(8).fill("TypeError")],
  ["((d) => [d.encoding, d.fatal, d.ignoreBOM, String(d), String(new TextEncoder())])(new TextDecoder())", ["utf-8", false, false, "[object TextDecoder]", "[object TextEncoder]"]],
  ["((d) => [d.fatal, d.ignoreBOM])(new TextDecoder('utf-8', { fatal: 1, ignoreBOM: 'a' }))", [true, true]],
  // Without bytes, and from each kind of a view.
  ["[new TextDecoder().decode(), new TextDecoder().decode(new Uint8Array([97, 98, 99]).subarray(1)), new TextDecoder().decode(new Uint16Array([0x6261])), new TextDecoder().decode(new Uint8Array([97]).buffer), new TextDecoder().decode(new DataView(new Uint8Array([97, 98]).buffer, 1))]", ["", "bc", "ab", "a", "b"]],
  // The mark at the start goes away once.
  ["[[], [{ ignoreBOM: true }]].map((more) => [...new TextDecoder('utf-8', ...more).decode(new Uint8Array([239, 187, 191, 239, 187, 191, 97]))].map((c) => c.codePointAt(0)))", [[65279, 97], [65279, 65279, 97]]],
  // Wrong bytes: how many are lost at a time. https://encoding.spec.whatwg.org/#utf-8-decoder
  ["[[0x80], [0xc0, 0xaf], [0xe0, 0x80, 0x80], [0xed, 0xa0, 0x80], [0xf0, 0x9f, 0x98], [0xf0, 0x9f, 0x98, 0x61], [0xf4, 0x90, 0x80, 0x80], [0xe2, 0x82, 0xe2, 0x82, 0xac], [0xff, 0x61], [0xc3]].map((bytes) => new TextDecoder().decode(new Uint8Array(bytes)))", ["\ufffd", "\ufffd\ufffd", "\ufffd\ufffd\ufffd", "\ufffd\ufffd\ufffd", "\ufffd", "\ufffda", "\ufffd\ufffd\ufffd\ufffd", "\ufffd\u20ac", "\ufffda", "\ufffd"]],
  ["[[0x80], [0xe2, 0x82], [0x61]].map((bytes) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes)); } catch (error) { return error.name; } })", ["TypeError", "TypeError", "a"]],
  // In parts.
  ["((d) => [d.decode(new Uint8Array([0xf0, 0x9f]), { stream: true }), d.decode(new Uint8Array([0x98]), { stream: true }), d.decode(new Uint8Array([0x80, 0xe2]), { stream: true }), d.decode(), d.decode(new Uint8Array([0x82]))])(new TextDecoder())", ["", "", "\u{1f600}", "\ufffd", "\ufffd"]],
  ["((d) => [d.decode(new Uint8Array([239, 187]), { stream: true }), d.decode(new Uint8Array([191, 97]), { stream: true }), [...d.decode(new Uint8Array([239, 187, 191]))].length, d.decode(new Uint8Array([239, 187, 191, 98]))])(new TextDecoder())", ["", "a", 1, "b"]],
  // The names of the two encodings that we have.
  ["['utf8', ' UTF-8\\n', 'unicode-1-1-utf-8', 'unicode11utf8', 'unicode20utf8', 'x-unicode20utf8'].map((name) => new TextDecoder(name).encoding)", Array(6).fill("utf-8")],
  ["['ansi_x3.4-1968', 'ascii', 'cp1252', 'cp819', 'csisolatin1', 'ibm819', 'iso-8859-1', 'iso-ir-100', 'iso8859-1', 'iso88591', 'iso_8859-1', 'iso_8859-1:1987', 'l1', 'latin1', 'us-ascii', 'windows-1252', 'x-cp1252'].map((name) => new TextDecoder(name).encoding)", Array(17).fill("windows-1252")],
  // Every byte in windows-1252.
  ["new TextDecoder('ascii').decode(Uint8Array.from({ length: 128 }, (_, i) => i + 128))", `\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178${String.fromCharCode(...Array.from({ length: 96 }, (_, i) => i + 160))}`],
  ["new TextDecoder('latin1', { fatal: true }).decode(Uint8Array.from({ length: 128 }, (_, i) => i)) === String.fromCharCode(...Array.from({ length: 128 }, (_, i) => i))", true],
  // What comes after an error in a part. We had expected "bc", because the standard keeps the bytes that were not read. Chrome drops them.
  ["((d) => { const out = []; for (const bytes of [[97, 255, 98], [99]]) try { out.push(d.decode(new Uint8Array(bytes), { stream: true })); } catch (error) { out.push(error.name); } return out; })(new TextDecoder('utf-8', { fatal: true }))", ["TypeError", "c"]],
];
/**
 * https://html.spec.whatwg.org/multipage/system-state.html#the-navigator-object, in a page that is no secure context. There a browser leaves out
 * the clipboard, service workers and the like, and packages take the way that they have for this. The names and fixed values were not
 * expected here first: record.mjs writes them into src/navigator-parts.ts. Asked in the test of the writing API too.
 */
export const NAVIGATOR: [code: string, answer: unknown][] = [
  ["[typeof navigator, navigator === window.navigator, Object.prototype.toString.call(navigator), 'navigator' in window]", ["object", true, "[object Navigator]", true]],
  ["['serviceWorker', 'clipboard', 'mediaDevices', 'gpu', 'credentials', 'locks', 'storage', 'userAgentData', 'requestMediaKeySystemAccess', 'share', 'wakeLock'].filter((name) => name in navigator || navigator[name] !== undefined)", []],
  ["[isSecureContext, typeof caches, 'isSecureContext' in window]", [false, "undefined", true]],
  // Names that other browsers have.
  ["['msMaxTouchPoints', 'brave', 'standalone', 'oscpu', 'buildID'].map((name) => typeof navigator[name])", Array(5).fill("undefined")],
  ["[navigator.languages[0] === navigator.language, Object.isFrozen(navigator.languages), navigator.languages === navigator.languages]", [true, true, true]],
  ["[navigator.userAgent.startsWith(`${navigator.appCodeName}/`), navigator.userAgent.endsWith(navigator.appVersion)]", [true, true]],
  ["[navigator.userActivation.isActive, navigator.userActivation.hasBeenActive, navigator.javaEnabled(), navigator.plugins.length, navigator.mimeTypes.length]", [false, false, false, 0, 0]],
  ["[typeof navigator.permissions, typeof navigator.connection, typeof navigator.sendBeacon, typeof navigator.vibrate]", ["object", "object", "function", "function"]],
  // The speed of the network, which packages for loading data ask for: https://wicg.github.io/netinfo/#networkinformation-interface. The other
  // values there are not asked, because `downlink` differs from one start of Chrome to the next.
  ["[navigator.connection.effectiveType, navigator.connection.saveData]", ["4g", false]],
  // Everything is on the prototype, and only read. A new name can be written.
  ["[Object.keys(navigator).length, 'userAgent' in navigator, Object.hasOwn(navigator, 'userAgent'), Object.hasOwn(Object.getPrototypeOf(navigator), 'userAgent')]", [0, true, false, true]],
  ["['userAgent', 'plugins'].map((name) => { try { navigator[name] = 'own'; } catch (error) { return error.name; } })", ["TypeError", "TypeError"]],
  ["(() => { try { navigator = 1; } catch (error) { return error.name; } })()", "TypeError"],
  ["(navigator.madeUp = 1, [navigator.madeUp, delete navigator.madeUp, navigator.madeUp === undefined])", [1, true, true]],
];

/**
 * Messages between the two ports of a MessageChannel, and in which order they come with promise jobs, timers and animation frames.
 * The code runs in an animation frame, with `a` and `b` for the ports. What it gives to log() by the end of the next 60 ms is the answer.
 * https://html.spec.whatwg.org/multipage/web-messaging.html#message-ports. It leaves open which of two kinds of tasks comes first. Where
 * that matters, the answer is what we expect of Chrome: the order in which they were asked for.
 */
export const MESSAGES: [code: string, answer: unknown[]][] = [
  // As the scheduler of React does it: each message sends the next one.
  ["a.onmessage = ({ data }) => { log(`m${data}`); Promise.resolve().then(() => log(`p${data}`)); if (data < 3) b.postMessage(data + 1); }; b.postMessage(1); log('end')", ["end", "m1", "p1", "m2", "p2", "m3", "p3"]],
  ["a.onmessage = ({ data }) => log(data); b.postMessage(1); b.postMessage(2); Promise.resolve().then(() => log('p')); queueMicrotask(() => log('q'))", ["p", "q", 1, 2]],
  ["a.onmessage = ({ data }) => log(data); setTimeout(() => log('t'), 0); b.postMessage(1)", ["t", 1]],
  ["a.onmessage = ({ data }) => log(data); b.postMessage(1); setTimeout(() => log('t'), 0)", [1, "t"]],
  ["a.onmessage = ({ data }) => { log(data); if (data < 4) b.postMessage(data + 1); }; b.postMessage(1); setTimeout(() => log('t'), 0)", [1, "t", 2, 3, 4]],
  ["a.onmessage = ({ data }) => { log(data); if (data === 1) { setTimeout(() => log('t'), 0); b.postMessage(2); b.postMessage(3); } }; b.postMessage(1)", [1, "t", 2, 3]],
  // The next animation frame is about 16 ms away.
  ["a.onmessage = ({ data }) => { log(data); if (data < 5) b.postMessage(data + 1); }; requestAnimationFrame(() => log('f')); b.postMessage(1)", [1, 2, 3, 4, 5, "f"]],
  ["a.onmessage = ({ data }) => { log(data); requestAnimationFrame(() => { log('f'); if (data < 3) b.postMessage(data + 1); }); }; b.postMessage(1)", [1, "f", 2, "f", 3, "f"]],
  ["a.onmessage = ({ data }) => log(`a${data}`); b.onmessage = ({ data }) => { log(`b${data}`); b.postMessage(2); }; a.postMessage(1); b.postMessage(1)", ["b1", "a1", "a2"]],
  // Setting onmessage starts the port, and addEventListener() does not.
  ["b.postMessage(1); a.addEventListener('message', ({ data }) => log(data)); setTimeout(() => { log('t'); a.start(); }, 20)", ["t", 1]],
  ["b.postMessage(1); b.postMessage(2); setTimeout(() => { log('t'); a.onmessage = ({ data }) => log(data); }, 20)", ["t", 1, 2]],
  ["a.onmessage = ({ data }) => log(data); b.postMessage(1); a.close()", []],
  ["a.onmessage = ({ data }) => log(data); b.postMessage(1); b.close()", [1]],
  ["a.onmessage = ({ data }) => log(data); a.close(); b.postMessage(1); a.postMessage(1); log('no error')", ["no error"]],
  ["a.onmessage = ({ data }) => { log(data); a.onmessage = null; }; b.postMessage(1); b.postMessage(2)", [1]],
  ["a.onmessage = ({ data }) => { log(data); a.close(); }; b.postMessage(1); b.postMessage(2)", [1]],
  // The value is copied when it is sent.
  ["const sent = { x: [1] }; a.onmessage = ({ data }) => log(data, data === sent); b.postMessage(sent); sent.x.push(2)", [{ x: [1] }, false]],
  ["try { b.postMessage(); } catch (error) { log(error.name); }", ["TypeError"]],
  ["a.onmessage = function (event) { log(this === a, event.type, event.data === undefined, event.target === a, event.currentTarget === a, event.origin, event.lastEventId, event.source, event.ports.length, event.isTrusted, Object.prototype.toString.call(event)); }; b.postMessage(undefined)", [true, "message", true, true, true, "", "", null, 0, true, "[object MessageEvent]"]],
  // A message is no timer, so it has no number that could be cleared.
  ["a.onmessage = ({ data }) => log(data); b.postMessage(1); const last = setTimeout(() => log('t'), 0); for (let id = last; id > last - 9; id--) { clearTimeout(id); clearInterval(id); }", [1]],
  // Promise jobs run after each listener.
  ["for (const n of [1, 2]) a.addEventListener('message', ({ data }) => { log(`${data}${n}`); Promise.resolve().then(() => log('p')); }); a.start(); b.postMessage('x'); b.postMessage('y')", ["x1", "p", "x2", "p", "y1", "p", "y2", "p"]],
  ["const twice = ({ data }) => log(data); a.addEventListener('message', twice); a.addEventListener('message', twice); a.addEventListener('message', twice, { once: true, capture: true }); a.start(); b.postMessage(1); b.postMessage(2)", [1, 1, 2]],
  ["const gone = () => log('gone'); a.addEventListener('message', gone); a.removeEventListener('message', gone); a.addEventListener('message', { handleEvent: ({ data }) => log(data) }); a.start(); b.postMessage(1)", [1]],
  ["log(a.onmessage, typeof a.start, typeof a.close, a === channel.port1, Object.prototype.toString.call(a), Object.prototype.toString.call(channel), a instanceof MessagePort, a instanceof EventTarget, channel instanceof MessageChannel); a.onmessage = 5; log(a.onmessage)", [null, "function", "function", true, "[object MessagePort]", "[object MessageChannel]", true, true, true, null]],
  ["for (const make of [() => new MessagePort(), () => MessageChannel()]) { try { make(); } catch (error) { log(error.name); } }", ["TypeError", "TypeError"]],
];

/**
 * The lists of a browser: classList, and what core-js looks at while it loads.
 * https://dom.spec.whatwg.org/#interface-domtokenlist, https://webidl.spec.whatwg.org/#js-iterator and #js-iterable
 */
const LISTS_OF_LISTS = "CSSRuleList CSSStyleDeclaration CSSValueList ClientRectList DOMRectList DOMStringList DOMTokenList DataTransferItemList FileList HTMLAllCollection HTMLCollection HTMLFormElement HTMLSelectElement MediaList MimeTypeArray NamedNodeMap NodeList PaintRequestList Plugin PluginArray SVGLengthList SVGNumberList SVGPathSegList SVGPointList SVGStringList SVGTransformList SourceBufferList StyleSheetList TextTrackCueList TextTrackList TouchList";
const onSpan = (code: string) => `(() => { const e = document.createElement('span'), list = e.classList; ${code} })()`;
export const LISTS: [code: string, answer: unknown][] = [
  [onSpan("list.add('a', 'b', 'a'); return [e.getAttribute('class'), list.length, list[0], list[2] === undefined, list.item(1), list.item(2), list.contains('b'), list.contains('B'), String(list), list.value]"), ["a b", 2, "a", true, "b", null, true, false, "a b", "a b"]],
  [onSpan("list.add('a'); const said = [list.toggle('a'), list.toggle('a'), list.toggle('x', false), list.toggle('x', true), list.toggle('x', true), list.replace('x', 'y'), list.replace('q', 'z')]; return [...said, list.value]"), [false, true, false, true, true, true, false, "a y"]],
  [onSpan("e.setAttribute('class', '  a \\n b a '); const before = [list.length, list.value]; list.add('b'); return [...before, list.value]"), [2, "  a \n b a ", "a b"]],
  [onSpan("list.remove('a'); const before = e.hasAttribute('class'); list.add('a', 'b'); list.remove('b', 'a', 'c'); return [before, list.length, list.value]"), [false, 0, ""]],
  [onSpan("list.add('a', 'b', 'c'); list.replace('a', 'c'); return list.value"), "c b"],
  [onSpan("return [() => list.add(''), () => list.add('a', 'b c'), () => list.remove('\\t'), () => list.toggle('')].map((run) => { try { run(); } catch (error) { return error.name; } })"), ["SyntaxError", "InvalidCharacterError", "InvalidCharacterError", "SyntaxError"]],
  [onSpan("return [list.contains(''), list.contains('a b')]"), [false, false]],
  [onSpan("list.add('a', 'b'); const said = []; list.forEach((one, at, all) => said.push(one, at, all === list)); return [...said, [...list], [...list.keys()], [...list.values()], [...list.entries()], Array.from(list), 0 in list, 2 in list]"), ["a", 0, true, "b", 1, true, ["a", "b"], [0, 1], ["a", "b"], [[0, "a"], [1, "b"]], ["a", "b"], true, false]],
  // A list that changes while it is walked through.
  [onSpan("list.add('a', 'b', 'c'); const said = []; for (const one of list) { said.push(one); list.remove(one); } return [said, list.value]"), [["a", "c"], "b"]],
  [onSpan("e.classList = 'x  y'; return [list === e.classList, list.length, e.getAttribute('class'), Object.prototype.toString.call(list), list instanceof DOMTokenList, list.constructor === DOMTokenList]"), [true, 2, "x  y", "[object DOMTokenList]", true, true]],
  [onSpan("list.value = 'u v'; return [e.getAttribute('class'), list.length]"), ["u v", 2]],
  // What core-js asks.
  ["[typeof document.all, !document.all, 'all' in document]", ["undefined", true, true]],
  [`'${LISTS_OF_LISTS}'.split(' ').filter((name) => window[name] === undefined)`, ["CSSValueList", "ClientRectList", "PaintRequestList", "SVGPathSegList"]],
  [`'${LISTS_OF_LISTS}'.split(' ').filter((name) => window[name] !== undefined && window[name].prototype[Symbol.iterator] !== Array.prototype.values)`, []],
  [`'${LISTS_OF_LISTS}'.split(' ').filter((name) => window[name] !== undefined && !(Object.hasOwn(window[name].prototype, Symbol.toStringTag) && window[name].prototype[Symbol.toStringTag] === name))`, []],
  ["['NodeList', 'DOMTokenList'].map((name) => ['keys', 'values', 'entries', 'forEach'].every((method) => window[name].prototype[method] === Array.prototype[method]))", [true, true]],
  ["[() => new NodeList(), () => new DOMTokenList()].map((make) => { try { make(); } catch (error) { return error.name; } })", ["TypeError", "TypeError"]],
];

/** A cue for subtitles, which hls.js makes while it loads: https://w3c.github.io/webvtt/#the-vttcue-interface and https://html.spec.whatwg.org/multipage/media.html#texttrackcue */
export const CUES: [code: string, answer: unknown][] = [
  // The standard has lineAlign and positionAlign too. We expected them, and Chrome does not have them.
  ["(() => { const c = new VTTCue(0, 0, ''); return [c.startTime, c.endTime, c.text, c.id, c.pauseOnExit, c.track, c.region, c.vertical, c.snapToLines, c.line, c.lineAlign, c.position, c.positionAlign, c.size, c.align, c.onenter, c.onexit]; })()", [0, 0, "", "", false, null, null, "", true, "auto", null, "auto", null, 100, "center", null, null]],
  ["(() => { const c = new VTTCue('1.5', Infinity, 7); return [c.startTime, c.endTime === Infinity, c.text, Object.prototype.toString.call(c), c instanceof VTTCue, c instanceof TextTrackCue, c instanceof EventTarget]; })()", [1.5, true, "7", "[object VTTCue]", true, true, true]],
  ["[[], [0, 1], [NaN, 1, ''], [Infinity, 1, ''], [0, NaN, ''], [0, -Infinity, '']].map((given) => { try { new VTTCue(...given); return 'made'; } catch (error) { return error.name; } })", ["TypeError", "TypeError", "TypeError", "TypeError", "TypeError", "TypeError"]],
  ["[() => VTTCue(0, 0, ''), () => new TextTrackCue()].map((run) => { try { run(); return 'made'; } catch (error) { return error.name; } })", ["TypeError", "TypeError"]],
  ["(() => { const c = new VTTCue(1, 2, 'a'); c.startTime = 3; c.endTime = '4'; c.text = null; c.id = 5; c.pauseOnExit = 1; c.vertical = 'rl'; c.line = 2; c.position = 30; c.size = 40; c.align = 'left'; c.snapToLines = 0; return [c.startTime, c.endTime, c.text, c.id, c.pauseOnExit, c.vertical, c.line, c.position, c.size, c.align, c.snapToLines]; })()", [3, 4, "null", "5", true, "rl", 2, 30, 40, "left", false]],
  // A word that is not in the list is left out, and a number outside of 0 to 100 is an error.
  ["(() => { const c = new VTTCue(1, 2, 'a'); c.align = 'middle'; c.vertical = 'up'; const said = ['position', 'size', 'line', 'startTime'].map((name) => { try { c[name] = name === 'line' || name === 'startTime' ? NaN : 101; return 'set'; } catch (error) { return error.name; } }); return [...said, c.align, c.vertical, c.position, c.size, c.startTime]; })()", ["IndexSizeError", "IndexSizeError", "TypeError", "TypeError", "center", "", "auto", 100, 1]],
];
/** core-js asks for the names in the window while it loads. */
export const NAMES: [code: string, answer: unknown][] = [
  ["[globalThis instanceof Window, globalThis instanceof EventTarget]", [true, true]],
  // The prototype keeps the class, whatever the project puts under its name.
  ["((first) => { window.Window = 5; const kept = window.constructor === first; window.Window = first; return kept; })(Window)", true],
  ["(() => { const all = Object.getOwnPropertyNames(window); return [all.includes('Array'), all.includes('fetch'), all.includes('localStorage'), all.includes('innerWidth'), all.includes('document'), all.includes('NaN'), all.includes('addEventListener'), all.includes('toString'), all.includes('madeUp'), new Set(all).size === all.length]; })()", [true, true, true, true, true, true, false, false, false, true]],
  ["(window.madeUp = 1, globalThis.madeUpToo = 1, [Object.getOwnPropertyNames(window).filter((name) => name.startsWith('madeUp')).sort(), delete window.madeUp, delete window.madeUpToo, Object.getOwnPropertyNames(window).some((name) => name.startsWith('madeUp'))])", [["madeUp", "madeUpToo"], true, true, false]],
];
/**
 * What packages ask while they load, and a browser does not have, or answers without a page: core-js, paper and "@react-three/fiber".
 * https://wicg.github.io/is-input-pending/#dom-scheduling-isinputpending: nobody touches the page.
 */
export const NOT_THERE: [code: string, answer: unknown][] = [
  ["[typeof navigator.scheduling.isInputPending, navigator.scheduling.isInputPending(), navigator.scheduling.isInputPending({ includeContinuous: true }), navigator.scheduling.isInputPending.length]", ["function", false, false, 0]],
  // https://webidl.spec.whatwg.org/#js-iterable: only a class that is declared as iterable has the four.
  ["['CSSRuleList', 'HTMLCollection', 'NamedNodeMap', 'StyleSheetList', 'NodeList', 'DOMTokenList'].map((name) => typeof window[name].prototype.values)", ["undefined", "undefined", "undefined", "undefined", "function", "function"]],
  [`'${LISTS_OF_LISTS}'.split(' ').filter((name) => window[name] !== undefined && new Set(['keys', 'values', 'entries', 'forEach'].map((part) => window[name].prototype[part] === Array.prototype[part] || (window[name].prototype[part] === undefined ? 'none' : 'other'))).size !== 1)`, []],
  // They can be put in, and taken out again.
  ["(() => { const p = CSSRuleList.prototype; const own = () => 7; const out = [typeof p.values]; p.values = own; out.push(p.values === own, 'values' in p, Object.getOwnPropertyDescriptor(p, 'values').enumerable, delete p.values, 'values' in p); return out; })()", ["undefined", true, true, true, true, false]],
  ["(() => { const p = HTMLCollection.prototype; const own = () => 7; Object.defineProperty(p, 'forEach', { value: own, configurable: true, writable: true }); const is = Object.getOwnPropertyDescriptor(p, 'forEach'); return [p.forEach === own, is.enumerable, is.writable, delete p.forEach, typeof p.forEach, typeof StyleSheetList.prototype.forEach]; })()", [true, false, true, true, "undefined", "undefined"]],
  ["[document.get, document.documentMode, 'get' in document, 'cookie' in document, 'styleSheets' in document, 'ontouchstart' in document, 'toString' in document]", [null, null, false, true, true, false, true]],
  // https://html.spec.whatwg.org/multipage/dom.html#dom-document-readystate, while the script runs. Remotion 4.0.550 gives the same there.
  ["(() => { const at = document.readyState; return at === 'loading' || at === 'complete'; })()", true],
  // core-js marks its own classes like this, and looks for the mark.
  ["[Observable.sham, fetch.sham, document.createTextNode.sham, 'sham' in Observable, Object.getOwnPropertyDescriptor(Observable, 'sham'), Object.hasOwn(fetch, 'sham')]", [null, null, null, false, null, false]],
];

/** What core-js asks of `structuredClone()` while it loads: https://html.spec.whatwg.org/multipage/structured-data.html#structuredserializeinternal */
export const CLONES: [code: string, answer: unknown][] = [
  ["(() => { const one = new Set([1, 'a', { b: 2 }]); one.more = 1; const c = structuredClone(one); return [c instanceof Set, c !== one, [...c], c.more === undefined, [...c][2] === [...one][2]]; })()", [true, true, [1, "a", { b: 2 }], true, false]],
  ["(() => { const key = {}; const c = structuredClone(new Map([[key, [key]], ['m', new Map()]])); return [c instanceof Map, [...c.keys()][0] === [...c.values()][0][0], c.has(key), c.get('m') instanceof Map, c.size]; })()", [true, true, false, true, 2]],
  ["(() => { const one = new Set(); one.add(one); const c = structuredClone(one); const map = new Map(); map.set(map, map); const m = structuredClone(map); return [c.has(c), c.has(one), m.get(m) === m]; })()", [true, false, true]],
  ["(() => { class Mine extends Set { add(value) { return super.add(value + 1); } } const c = structuredClone(new Mine([1])); return [c.constructor === Set, [...c]]; })()", [true, [2]]],
  ["(() => { const one = new Set([1]); const c = structuredClone({ get first() { one.add(2); return 1; }, one }); return [...c.one]; })()", [1, 2]],
  ["[1, 'ab', false, 5n].map((value) => { const one = Object(value); one.more = 1; const c = structuredClone(one); return [typeof c, c.constructor.name, c.more === undefined, String(c.valueOf()), typeof c.valueOf()]; })", [["object", "Number", true, "1", "number"], ["object", "String", true, "ab", "string"], ["object", "Boolean", true, "false", "boolean"], ["object", "BigInt", true, "5", "bigint"]]],
  ["(() => { const one = Object(1); const c = structuredClone([one, one]); return [c[0] === c[1], Object.is(structuredClone(Object(-0)).valueOf(), -0)]; })()", [true, true]],
  ["[new Error('a'), new TypeError('b'), new RangeError(), new AggregateError([1], 'c'), Object.assign(new Error('d'), { name: 'Mine', code: 5 }), Object.assign(new Error('e'), { name: 'SyntaxError' })].map((one) => { const c = structuredClone(one); return [c.constructor.name, c.name, c.message, Object.hasOwn(c, 'message'), Object.hasOwn(c, 'name'), Object.keys(c), Object.prototype.toString.call(c), c.stack === one.stack]; })",
    [["Error", "Error", "a", true, false, [], "[object Error]", true], ["TypeError", "TypeError", "b", true, false, [], "[object Error]", true], ["RangeError", "RangeError", "", false, false, [], "[object Error]", true], ["Error", "Error", "c", true, false, [], "[object Error]", true], ["Error", "Error", "d", true, false, [], "[object Error]", true], ["SyntaxError", "SyntaxError", "e", true, false, [], "[object Error]", true]]],
  ["(() => { class Mine extends Error {} const one = new Mine('a'); const c = structuredClone({ a: one, b: one }); return [c.a === c.b, c.a.constructor.name, c.a.message, Object.getOwnPropertyDescriptor(c.a, 'message').enumerable]; })()", [true, "Error", "a", false]],
  ["(() => { const one = new Error('a'); Object.defineProperty(one, 'message', { get: () => 'b' }); const other = new Error(); other.message = 5; return [one, other].map((given) => { const c = structuredClone(given); return [c.message, Object.hasOwn(c, 'message')]; }); })()", [["", false], ["5", true]]],
  ["[[{}], [[]], [{ done: true }, {}]].map((transfer) => { try { structuredClone({ a: 1 }, { transfer }); } catch (error) { return [error.name, error.code, error instanceof DOMException]; } })", [["DataCloneError", 25, true], ["DataCloneError", 25, true], ["DataCloneError", 25, true]]],
  // https://webidl.spec.whatwg.org/#idl-DOMException, the serialization steps
  ["(() => { const one = new DOMException('a', 'DataCloneError'); one.more = 1; const c = structuredClone({ a: one, b: one }); const d = structuredClone(new DOMException('b', 'Mine')); return [c.a === c.b, c.a !== one, c.a instanceof DOMException, c.a.name, c.a.message, c.a.code, c.a.more === undefined, d.name, d.code]; })()", [true, true, true, "DataCloneError", "a", 25, true, "Mine", 0]],
  ["(() => { let read = false; try { structuredClone({ get a() { read = true; } }, { transfer: [{}] }); } catch { return read; } })()", false],
];
