// Used here and by the bundler, so it imports nothing.

/**
 * Globals of a browser page or a worker, from https://developer.mozilla.org/en-US/docs/Web/API and the pages Window and WorkerGlobalScope
 * below it, read on 2026-12-29. WebAssembly is from https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface.
 * Not every global is here. Names that are more often a forgotten variable or import are left out, such as name, event, status, Text
 * and Audio. They keep the ordinary error.
 */
const NAMES = `
window self document navigator location history screen localStorage sessionStorage indexedDB caches cookieStore customElements
innerWidth innerHeight outerWidth outerHeight devicePixelRatio visualViewport scrollX scrollY screenX screenY isSecureContext crossOriginIsolated
alert confirm prompt atob btoa fetch matchMedia getComputedStyle getSelection scrollTo scrollBy postMessage importScripts reportError createImageBitmap
requestAnimationFrame cancelAnimationFrame requestIdleCallback cancelIdleCallback setImmediate clearImmediate scheduler speechSynthesis trustedTypes
showOpenFilePicker showSaveFilePicker showDirectoryPicker queryLocalFonts
Window Document DocumentFragment DocumentType Element Node NodeList NodeIterator TreeWalker NamedNodeMap Attr CharacterData ShadowRoot StaticRange XMLDocument
DOMException DOMImplementation DOMMatrix DOMMatrixReadOnly DOMParser DOMPoint DOMPointReadOnly DOMQuad DOMRect DOMRectList DOMRectReadOnly DOMStringMap DOMTokenList
XMLSerializer XPathEvaluator XPathResult XSLTProcessor CustomElementRegistry ElementInternals MathMLElement
MutationObserver MutationRecord ResizeObserver ResizeObserverEntry IntersectionObserver IntersectionObserverEntry PerformanceObserver ReportingObserver
CSS CSSRule CSSRuleList CSSStyleDeclaration CSSStyleRule CSSStyleSheet CSSStyleValue CSSUnitValue CSSNumericValue StyleSheet StyleSheetList MediaQueryList FontFaceSet
KeyframeEffect AnimationEffect AnimationTimeline DocumentTimeline ScrollTimeline ViewTimeline ViewTransition
Event EventTarget EventSource CustomEvent UIEvent MouseEvent PointerEvent KeyboardEvent TouchEvent WheelEvent InputEvent FocusEvent DragEvent ClipboardEvent
CompositionEvent AnimationEvent TransitionEvent MessageEvent ProgressEvent ErrorEvent CloseEvent StorageEvent PopStateEvent HashChangeEvent PromiseRejectionEvent
Navigator Location History Screen Storage Performance PerformanceEntry PerformanceMark PerformanceMeasure Crypto CryptoKey SubtleCrypto
AbortController AbortSignal Headers Request Response FormData URL URLSearchParams URLPattern XMLHttpRequest WebSocket WebTransport BroadcastChannel MessageChannel MessagePort
Blob File FileList FileReader FileReaderSync DataTransfer Clipboard ClipboardItem TextDecoder TextEncoder TextDecoderStream TextEncoderStream
ReadableStream WritableStream TransformStream CompressionStream DecompressionStream ByteLengthQueuingStrategy CountQueuingStrategy
Worker SharedWorker ServiceWorker ServiceWorkerContainer WorkerGlobalScope DedicatedWorkerGlobalScope Worklet WebAssembly
IDBCursor IDBDatabase IDBFactory IDBIndex IDBKeyRange IDBObjectStore IDBRequest IDBTransaction Cache CacheStorage
Image ImageBitmap ImageBitmapRenderingContext ImageData ImageDecoder OffscreenCanvas OffscreenCanvasRenderingContext2D CanvasRenderingContext2D CanvasGradient CanvasPattern Path2D TextMetrics
WebGLRenderingContext WebGL2RenderingContext WebGLBuffer WebGLFramebuffer WebGLProgram WebGLRenderbuffer WebGLShader WebGLTexture WebGLUniformLocation WebGLVertexArrayObject
GPU GPUAdapter GPUBuffer GPUCanvasContext GPUDevice GPUTexture
AudioContext OfflineAudioContext BaseAudioContext AudioBuffer AudioNode AudioParam AudioWorklet AudioWorkletNode AudioData AudioDecoder AudioEncoder AnalyserNode GainNode OscillatorNode
MediaSource MediaStream MediaStreamTrack MediaRecorder MediaError MediaMetadata SourceBuffer VideoFrame VideoDecoder VideoEncoder VideoColorSpace EncodedAudioChunk EncodedVideoChunk
SpeechRecognition SpeechSynthesisUtterance VTTCue TextTrack TimeRanges Gamepad Touch TouchList DeviceMotionEvent DeviceOrientationEvent
HTMLElement HTMLAnchorElement HTMLAreaElement HTMLAudioElement HTMLBRElement HTMLBaseElement HTMLBodyElement HTMLButtonElement HTMLCanvasElement HTMLDListElement HTMLDataElement
HTMLDataListElement HTMLDetailsElement HTMLDialogElement HTMLDivElement HTMLEmbedElement HTMLFieldSetElement HTMLFormElement HTMLHRElement HTMLHeadElement HTMLHeadingElement
HTMLHtmlElement HTMLIFrameElement HTMLImageElement HTMLInputElement HTMLLIElement HTMLLabelElement HTMLLegendElement HTMLLinkElement HTMLMapElement HTMLMediaElement HTMLMenuElement
HTMLMetaElement HTMLMeterElement HTMLModElement HTMLOListElement HTMLObjectElement HTMLOptGroupElement HTMLOptionElement HTMLOutputElement HTMLParagraphElement HTMLPictureElement
HTMLPreElement HTMLProgressElement HTMLQuoteElement HTMLScriptElement HTMLSelectElement HTMLSlotElement HTMLSourceElement HTMLSpanElement HTMLStyleElement HTMLTableCaptionElement
HTMLTableCellElement HTMLTableColElement HTMLTableElement HTMLTableRowElement HTMLTableSectionElement HTMLTemplateElement HTMLTextAreaElement HTMLTimeElement HTMLTitleElement
HTMLTrackElement HTMLUListElement HTMLUnknownElement HTMLVideoElement
SVGElement SVGAElement SVGAnimationElement SVGCircleElement SVGClipPathElement SVGDefsElement SVGEllipseElement SVGFilterElement SVGForeignObjectElement SVGGElement SVGGeometryElement
SVGGradientElement SVGGraphicsElement SVGImageElement SVGLineElement SVGLinearGradientElement SVGMarkerElement SVGMaskElement SVGPathElement SVGPatternElement SVGPolygonElement
SVGPolylineElement SVGRadialGradientElement SVGRectElement SVGSVGElement SVGStopElement SVGStyleElement SVGSymbolElement SVGTSpanElement SVGTextContentElement SVGTextElement
SVGTextPathElement SVGTextPositioningElement SVGUseElement SVGViewElement`;

export const BROWSER_NAMES: readonly string[] = NAMES.trim().split(/\s+/);
/** We set `document` and `MutationObserver`, and the engine of pkg/js brings the others. A test there fails if that changes. */
const HERE = ["document", "MutationObserver", "atob", "btoa", "DOMException"];
/**
 * What code looks for to find out whether it runs in a browser. They are there if the time follows the video. A host that lets it follow only if
 * the project needs it starts again with it once the project looks for one of them. Not here: names that are an error by name then too, such as
 * Blob and getComputedStyle, because a package that only looks for them could stop there.
 */
export const LOOKED_FOR: readonly string[] = [
  ..."window self innerWidth innerHeight devicePixelRatio matchMedia addEventListener removeEventListener requestAnimationFrame cancelAnimationFrame Window Document Node Element EventTarget".split(" "),
  ...BROWSER_NAMES.filter((name) => /^(?:HTML|SVG)\w*Element$/.test(name)),
];
export const MISSING_NAMES: readonly string[] = BROWSER_NAMES.filter((name) => !HERE.includes(name));
