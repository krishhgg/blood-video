// Says which part of the browser is missing when code uses a global that only a browser has. Nothing is put in its place.
import { throwerOf } from "./caller.ts";
import { type Diagnostic, problem, refusalOf } from "./problem.ts";

/**
 * Globals of a browser page or a worker, from https://developer.mozilla.org/en-US/docs/Web/API and the pages Window and WorkerGlobalScope
 * below it, read on 2026-12-29. WebAssembly is from https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface.
 * Not every global is here. Names that are more often a forgotten variable or import are left out, such as name, event, status, Text
 * and Audio. They keep the ordinary error.
 */
const NAMES: readonly string[] = `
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
SVGTextPathElement SVGTextPositioningElement SVGUseElement SVGViewElement`.trim().split(/\s+/);

// Texts are joined with + here, for the reason in caller.ts.
const whoUses = (by: string | null | undefined) => (by === undefined ? "" : by === null ? ", and the project's own code uses it" : ', and the npm package "' + by + '" uses it');
const OwnReferenceError = ReferenceError;
// From before the project loads, because it can replace them.
const { exec } = RegExp.prototype;
const { includes } = Array.prototype;
const { apply } = Reflect;

/** If the error comes from a global that only a browser has. Null for every other error, also for a misspelled variable. */
export function missingBrowserPart(error: unknown): Diagnostic | null {
  if (!(error instanceof OwnReferenceError)) return null;
  // V8 writes: x is not defined. QuickJS: 'x' is not defined.
  const name = apply(exec, /^'?([\w$]+)'? is not defined$/, [error.message])?.[1];
  if (name === undefined || name in globalThis || !apply(includes, NAMES, [name])) return null;
  const by = throwerOf(error);
  const fix = typeof by === "string" ? "Look for an option or a version of the package that works without a browser." : "Check typeof " + name + " before using it. If this is a variable or a component of your own, declare or import it.";
  return problem("browserGlobal", name, "this part of the browser does not exist here" + whoUses(by), fix);
}

/** What an error that stops the bundle while it loads says, with who has called what threw it. Null if it is just an error of the project. */
export function loadProblem(error: unknown): Diagnostic | null {
  const refused = refusalOf(error);
  return refused === null ? missingBrowserPart(error) : { ...refused, message: refused.message + whoUses(throwerOf(error as Error)) };
}

/** For a host that has only the message of the error, so that gets the whole report. */
export function explainLoadError(error: unknown): void {
  const found = loadProblem(error);
  if (found !== null) Reflect.set(error as Error, "message", `${found.code}: ${found.feature}: ${found.message}${found.fix === "" ? "" : `. ${found.fix}`}`);
}
