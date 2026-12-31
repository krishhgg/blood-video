// Uses of a browser that is not there, in the project and in a made-up package. One composition for each.
import { Component, useEffect, useRef, useState } from "react";
import { Composition, registerRoot, useCurrentFrame } from "remotion";
import { agent, catches, listens, looks, wrongName } from "test-page";

const gives = (run) => () => <p>{String(run(useCurrentFrame()))}</p>;
class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render = () => (this.state.failed ? <p>caught</p> : this.props.children);
}
/** Runs in an effect, with the element. */
const inEffect = (run) => () => {
  const ref = useRef(null);
  useEffect(() => void run(ref.current));
  return <img ref={ref} />;
};
const Agent = gives(agent);
const observes = (options) => inEffect(() => new MutationObserver(() => {}).observe(document.documentElement, options));
const cases = {
  Agent,
  WrongName: gives(wrongName),
  Looks: gives(looks),
  Catches: gives(catches),
  Caught: () => <Boundary><Agent /></Boundary>,
  Own: gives(() => window.innerWidth),
  OwnClass: gives(() => class extends HTMLElement {}),
  OwnWrites: gives(() => (localStorage = 1)),
  OwnMisspelled: gives(() => widnow.innerWidth),
  // In a browser these are globals too, but here somebody has more likely forgotten a variable or an import.
  OwnForgotten: gives(() => status),
  OwnComponent: () => <Text />,
  OwnLate: gives(() => {
    const read = () => navigator;
    const early = read();
    const navigator = 1;
    return early;
  }),
  // Far down, where the bundle has no line of a package.
  OwnEval: gives(() => (0, eval)(`${"\n".repeat(100_000)}navigator`)),
  OwnMoves: () => (useEffect(() => void requestAnimationFrame(() => {})), null),
  // Listeners for events that never come, and those that may.
  Quiet: () => {
    const [text, setText] = useState("quiet");
    const ref = useRef(null);
    useEffect(() => {
      const heard = () => setText("heard");
      const places = [document, document.documentElement, ref.current];
      window.addEventListener("keydown", heard, { passive: true });
      globalThis.addEventListener("load", heard);
      self.addEventListener("blur", { handleEvent: heard });
      window?.addEventListener("online", heard);
      document.addEventListener("DOMContentLoaded", heard);
      for (const place of places) for (const name of ["pointermove", "mouseenter", "scroll", "click"]) place.addEventListener(name, heard);
      const observer = new MutationObserver(heard);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
      return () => {
        observer.disconnect();
        window.removeEventListener("keydown", heard);
        for (const place of places) place.removeEventListener("scroll", heard);
      };
    });
    return <p ref={ref}>{text + useCurrentFrame() + typeof window + typeof addEventListener}</p>;
  },
  Resize: inEffect(() => window.addEventListener("resize", () => {})),
  Transition: inEffect((element) => element.addEventListener("transitionend", () => {})),
  DocumentUnknown: inEffect(() => document.addEventListener("made-up", () => {})),
  /** Any event on any target. */
  Listens: ({ target, name, capture }) => {
    const ref = useRef(null);
    useEffect(() => (target === "window" ? window.addEventListener(name, () => {}, capture) : { document, html: document.documentElement, ref: ref.current }[target].addEventListener(name, () => {}, capture)));
    return <img ref={ref} />;
  },
  LoadCapture: inEffect(() => document.addEventListener("load", () => {}, true)),
  LoadCaptureOption: inEffect(() => document.addEventListener("load", () => {}, { capture: true })),
  LoadOthers: () => {
    useEffect(() => {
      document.addEventListener("load", () => {}, { capture: false, once: true });
      document.addEventListener("load", () => {}, false);
      window.addEventListener("load", () => {}, true);
      document.addEventListener("scroll", () => {}, true);
    });
    return <p>quiet</p>;
  },
  ObservesNothing: observes({}),
  ObservesNoOptions: observes(),
  ObservesFalse: observes({ attributes: false, attributeFilter: ["class"], childList: true }),
  ObservesFalseAndFalse: observes({ childList: true, attributes: false, attributeOldValue: false, characterData: false, characterDataOldValue: false }),
  ObservesText: observes({ childList: true, characterData: false, characterDataOldValue: true }),
  ObservesOldValue: observes({ attributeOldValue: true }),
  ObservesInherited: observes(Object.create({ attributes: true })),
  ObservesUndefined: observes({ attributes: undefined, attributeOldValue: true }),
  ObservesUnrelated: observes({ attributes: true, get unrelated() { throw new Error("read"); } }),
  ObservesNull: observes({ attributes: null, attributeOldValue: true, childList: true }),
  // Only a name that is written in the code is sent to the writing API.
  DynamicName: () => {
    const name = ["add", "EventListener"].join("");
    return <p>{typeof globalThis[name] + typeof globalThis.addEventListener}</p>;
  },
  HtmlClass: inEffect(() => document.documentElement.classList),
  ObservesRef: inEffect((element) => new MutationObserver(() => {}).observe(element, { attributes: true })),
  ObservesTree: inEffect((element) => new MutationObserver(() => {}).observe(document.documentElement, { attributes: true, subtree: true })),
  Replaces: inEffect(() => { window.addEventListener = () => {}; }),
  WritesOn: inEffect(() => { "use strict"; window.addEventListener.mine = 1; }),
  Hidden: inEffect(() => { try { window.addEventListener("resize", () => {}); } catch {} }),
  OwnWindow: () => {
    const window = { addEventListener: (name) => name };
    return <p>{window.addEventListener("resize")}</p>;
  },
  PackageListens: inEffect(() => listens("keydown")),
  PackageResizes: inEffect(() => listens("resize")),
  OwnEffect: () => (useEffect(() => void fetch("a.json")), null),
  OwnThrows: gives(() => {
    throw new TypeError("navigator is not defined");
  }),
  // There is a document here.
  OwnSays: gives(() => {
    throw new ReferenceError("document is not defined");
  }),
  OwnReference: gives(() => {
    throw new ReferenceError("navigator is not defined");
  }),
  // The stack cannot be read.
  OwnStack: gives(() => {
    throw Object.defineProperty(new ReferenceError("window is not defined"), "stack", { get() { throw new Error("secondary"); } });
  }),
  // Neither can what these throw.
  OwnMessage: gives(() => {
    throw Object.defineProperty(new ReferenceError("window is not defined"), "message", { get() { throw new Error("secondary"); } });
  }),
  OwnSymbol: gives(() => {
    throw Object.defineProperty(new ReferenceError("window is not defined"), "message", { value: Symbol("window") });
  }),
  OwnNothing: gives(() => {
    throw Object.create(null);
  }),
  Assembly: gives(() => WebAssembly.compile),
};
if (globalThis.stopsLoading) Reflect.set = Reflect.defineProperty = () => { throw new Error("replaced"); };
if (globalThis.stopsLoading) throw Object.defineProperty(new ReferenceError("window is not defined"), "stack", { get() { throw new Error("secondary"); } });
if (globalThis.timerAsks) setTimeout(() => void navigator.userAgent, 0);

registerRoot(() => Object.entries(cases).map(([id, component]) => <Composition key={id} id={id} component={component} width={100} height={100} fps={30} durationInFrames={10} />));
