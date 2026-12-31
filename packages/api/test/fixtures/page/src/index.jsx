// What a page answers, and listeners for `resize` and for media queries. One composition for each case.
import { motion, motionValue } from "motion/react";
import { Component, useEffect, useId, useMemo, useReducer, useRef, useState } from "react";
import { Composition, continueRender, delayRender, Html5Audio, registerRoot, useCurrentFrame } from "remotion";

const say = (use) => () => <p>{JSON.stringify(use(useCurrentFrame()))}</p>;
const matches = (query) => window.matchMedia(query).matches;
const onResize = (run) => useEffect(() => (window.addEventListener("resize", run), () => window.removeEventListener("resize", run)));
function useCalls(also, options) {
  useState(() => void globalThis.calls.push("B"));
  useEffect(() => {
    const run = () => (globalThis.calls.push("R"), also?.(run));
    window.addEventListener("resize", run, options);
    window.matchMedia("(min-width: 100px)").addEventListener("change", () => void globalThis.calls.push("M"));
  }, []);
}
const outside = { count: 0 };
const moved = motionValue(0);
/** Made at the top of a module, before the size is known. */
const wide = window.matchMedia("(min-width: 768px)");
let fromTop = null;
// It hides that a component's own listener is gone, so a test can leave it out.
if (!globalThis.withoutTop) window.addEventListener("resize", () => fromTop?.());
/** Written by listeners, and never by a state. */
const module = { count: 0, once: 0, left: 0, ids: 0, beside: 0, zeros: 0, late: 0, tenths: 7, hundredths: 7, seconds: 0, open: false, width: 0, list: [] };

/** As shadcn/ui has it. */
function useIsMobile() {
  const [isMobile, setIsMobile] = useState(undefined);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const heard = () => setIsMobile(window.innerWidth < 768);
    query.addEventListener("change", heard);
    heard();
    return () => query.removeEventListener("change", heard);
  }, []);
  return isMobile;
}
class Counts extends Component {
  state = { count: 0 };
  heard = () => this.setState(({ count }) => ({ count: count + 1 }));
  componentDidMount = () => window.addEventListener("resize", this.heard);
  render = () => <p>still</p>;
}

const cases = {
  Values: say((frame) => [frame, window.innerWidth, globalThis.innerHeight, self.devicePixelRatio, typeof window, typeof window.matchMedia, document.hidden, document.visibilityState]),
  Square: say(() => matches("(orientation: portrait)")),
  Html: say(() => [document.documentElement.className, document.documentElement.classList.contains("dark"), document.documentElement.lang]),
  Queries: say(() => [
    wide.matches,
    ...["(min-width: 768px)", "(max-width: 767px)", "only screen and (min-width:100px) and (max-width: 767.5px)", "(min-width: 9999px), (orientation: portrait)", "(MAX-HEIGHT: 0)", "(width: 1920px)", "screen"].map(matches),
    ...["(prefers-reduced-motion: reduce)", "(prefers-reduced-motion)", "(prefers-color-scheme: dark)", "(prefers-color-scheme: light)", "(hover: hover)", "(pointer: coarse)", "(any-pointer: fine)"].map(matches),
  ]),
  ...Object.fromEntries(["print", "", "(min-width: 48rem)", "(min-width: 5)", "not (hover)", "(min-width: 1px) or (hover)", "(any-pointer: coarse)", "(made-up: 1px)", "(constructor)", "(hover: constructor)"].map((query, index) => [`Bad${index}`, say(() => matches(query))])),
  Sets: () => {
    const [size, setSize] = useState({ width: 0 });
    onResize(() => setSize({ width: window.innerWidth }));
    return <p>{`${size.width} in frame ${useCurrentFrame()}`}</p>;
  },
  // A ref, a memo and a state that are written again with the same.
  SetsAll: () => {
    const [, again] = useReducer((count) => count, 0);
    const [size, setSize] = useState(new Map());
    const ref = useRef(null);
    const element = useRef(null);
    const memo = useMemo(() => ({ list: [size, new (class {})()] }), [size]);
    useEffect(() => {}, [memo.list[1]]);
    const made = <i>made while rendering</i>;
    onResize(() => {
      ref.current = { made, all: new Set([1]), width: window.innerWidth, html: document.documentElement, query: wide, node: element.current, at: new Date(5), run: () => {} };
      ref.current.self = ref.current;
      memo.last = [1, 2];
      setSize(new Map([["width", { is: window.innerWidth, shown: <b>{window.innerWidth}</b> }]]));
      again();
    });
    return <p ref={element}>{`${size.get("width")?.is}`}</p>;
  },
  Once: () => {
    const [count, setCount] = useState(0);
    useEffect(() => {
      const run = () => setCount((old) => old + 1);
      window.addEventListener("resize", run, { once: true });
      window.addEventListener("resize", run, { once: true }); // The same one.
    }, []);
    return <p>{count}</p>;
  },
  Twice: () => {
    const [heard, setHeard] = useState([]);
    useEffect(() => {
      const all = [];
      const run = () => setHeard([...new Set([...heard, "same"])]);
      const listener = { handleEvent(event) { all[0] = [this === listener, event.type, event.target.innerWidth]; setHeard([...all]); } };
      window.addEventListener("resize", run);
      window.removeEventListener("resize", run);
      window.addEventListener("resize", null);
      window.addEventListener("resize", listener);
      window.addEventListener("resize", listener, { passive: true });
      window.removeEventListener("resize", listener, true); // Another one.
    }, []);
    return <p>{JSON.stringify(heard)}</p>;
  },
  FromTop: () => {
    const [width, setWidth] = useState(0);
    useEffect(() => ((fromTop = () => setWidth(window.innerWidth)), () => void (fromTop = null)), []);
    return <p>{width}</p>;
  },
  // The first frame that it hears stays, so a tree that has shown another frame would show that one.
  FirstHeard: () => {
    const [first, setFirst] = useState(null);
    const frame = useCurrentFrame();
    useEffect(() => ((fromTop = () => setFirst((old) => old ?? frame)), () => void (fromTop = null)));
    return <p>{first}</p>;
  },
  // What the listener sets starts a timer of 0 ms, and that shows something.
  Later: () => {
    const [text, setText] = useState("no");
    onResize(() => setTimeout(() => setText("later"), 0));
    return <p>{text}</p>;
  },
  Mobile: () => <p>{String(useIsMobile())}</p>,
  QuietQuery: () => {
    const [text, setText] = useState("quiet");
    useEffect(() => window.matchMedia("(prefers-reduced-motion: reduce)").addListener(() => setText("heard")), []);
    return <p>{text}</p>;
  },
  // In every tree React gives other ids, in a text, a class, a style and an attribute.
  Ids: () => {
    const ids = [useId(), useId()];
    onResize(() => {});
    return <p id={ids[1]} className={`a ${ids[0]}`} style={{ filter: `url(#${ids[1]})` }}>{ids[0] === ids[1] ? "same" : ids.join()}</p>;
  },
  // Errors.
  CountsState: () => {
    const [, setCount] = useState(0);
    onResize(() => setCount((count) => count + 1));
    return <p>still</p>;
  },
  CountsRef: () => {
    const ref = useRef(0);
    onResize(() => void ref.current++);
    return <p>still</p>;
  },
  CountsInRef: () => {
    const ref = useRef({ all: [] });
    onResize(() => void ref.current.all.push(1));
    return <p>still</p>;
  },
  CountsMemo: () => {
    const memo = useMemo(() => ({ count: 0 }), []);
    onResize(() => void memo.count++);
    return <p>still</p>;
  },
  CountsClass: Counts,
  CountsInstance: () => {
    const [, set] = useState(null);
    onResize(() => set(new (class {})()));
    return <p>still</p>;
  },
  CountsShown: () => {
    const [, again] = useState({});
    onResize(() => (outside.count++, again({})));
    return <p title={`${outside.count}`}>shown</p>;
  },
  CountsText: () => {
    const [, again] = useState({});
    onResize(() => (outside.count++, again({})));
    return <p>it is {outside.count}</p>;
  },
  CountsModule: () => (onResize(() => void module.count++), <p>{module.count}</p>),
  // The picture stays the same, and the sound does not.
  CountsSound: () => (onResize(() => void module.count++), <Html5Audio src="/public/a.wav" volume={1 / (1 + module.count)} />),
  // They are gone when the listeners are called again.
  CountsOnce: () => {
    useEffect(() => window.addEventListener("resize", () => void module.once++, { once: true }), []);
    return <p>{module.once}</p>;
  },
  CountsAndLeaves: () => {
    useEffect(() => {
      const run = () => (module.left++, window.removeEventListener("resize", run));
      window.addEventListener("resize", run);
    }, []);
    return <p>{module.left}</p>;
  },
  // Counts by itself, as functions for ids in packages do.
  CountsIds: () => {
    const [id] = useState(() => ++module.ids);
    onResize(() => {});
    return <p title={`clip-${id}`}>ids</p>;
  },
  // The same, and beside it, or in the same text, what a listener has counted.
  CountsBesideIds: () => {
    const [id] = useState(() => ++module.ids);
    onResize(() => void module.beside++);
    return <p title={`build-${id}`}>{module.beside}</p>;
  },
  CountsWithIds: () => {
    const [id] = useState(() => ++module.ids);
    onResize(() => void module.beside++);
    return <p>{`n${id + module.beside}`}</p>;
  },
  CountsOnceWithIds: () => {
    const [id] = useState(() => ++module.ids);
    useEffect(() => window.addEventListener("resize", () => void module.beside++, { once: true }), []);
    return <p>{`n${id + module.beside}`}</p>;
  },
  // These write down each build (B), and each call for `resize` (R) and for `change` of a media query (M).
  CallsSame: () => (useCalls(), <p>{useId()}</p>),
  CallsCounted: () => {
    const [id] = useState(() => ++module.ids);
    useCalls(() => void module.beside++);
    return <p title={`id-${id}`}>{module.beside}</p>;
  },
  CallsOnce: () => {
    useCalls(() => void module.beside++, { once: true });
    return <p>{module.beside}</p>;
  },
  CallsAndLeaves: () => {
    useCalls((run) => (module.beside++, window.removeEventListener("resize", run)));
    return <p>{module.beside}</p>;
  },
  Toggles: () => (onResize(() => void (module.open = !module.open)), <p>{module.open ? "open" : "closed"}</p>),
  // Two calls in one render change nothing.
  TogglesOnceWithIds: () => {
    const [id] = useState(() => ++module.ids);
    useEffect(() => window.addEventListener("resize", () => void (module.beside = 1 - module.beside), { once: true }), []);
    return <p>{`n${id + module.beside}`}</p>;
  },
  // Four texts of zeros are the same number.
  CountsZeros: () => (onResize(() => void module.zeros++), <p>{`a${"0".repeat(module.zeros + 1)}`}</p>),
  // The first two pictures have the same text, and the next two another one.
  CountsLateWithIds: () => {
    const [id] = useState(() => ++module.ids);
    onResize(() => void module.late++);
    return <p title={`late-${id}`}>{module.late < 3 ? "early" : "late"}</p>;
  },
  // "0.8", "0.9", "0.10" and "0.11": the listener moves it by a tenth, and something else by a hundredth.
  CountsTenths: () => {
    const [text, setText] = useState(() => (++module.hundredths / 100).toFixed(2));
    useEffect(() => window.addEventListener("resize", () => setText(String(++module.tenths / 10)), { once: true }), []);
    return <p>{text}</p>;
  },
  // "0:01" to "0:04": the first two from the listener, and the next two from what counts the builds.
  CountsSeconds: () => {
    const [id] = useState(() => ++module.ids);
    const [heard, setHeard] = useState(null);
    useEffect(() => window.addEventListener("resize", () => setHeard(++module.seconds), { once: true }), []);
    return <p>{`0:${String(heard ?? id).padStart(2, "0")}`}</p>;
  },
  // Not a number that rises, so nobody can tell.
  ChangesByItself: () => {
    const [id] = useState(() => "abcdefghijklmnopqrstuvwxyz"[module.ids++ % 26]);
    onResize(() => {});
    return <p>{id}</p>;
  },
  // Without the listener there is no such element.
  ShownWithIds: () => {
    const [id] = useState(() => ++module.ids);
    const [width, setWidth] = useState(0);
    onResize(() => setWidth(window.innerWidth));
    return <p>{width > 0 && <b title={`id-${id}`}>shown</b>}</p>;
  },
  // The same value each time, but the first frame does not have it yet.
  KeepsModule: () => (onResize(() => void (module.width = window.innerWidth)), <p>{module.width}</p>),
  FailsLater: () => {
    onResize(() => void module.list.push(1));
    if (module.list.length > 0) throw new Error("too late");
    return <p>fine</p>;
  },
  // An effect writes these, and only a second render of the same tree would show it. Every frame begins with a fresh one.
  Previous: () => {
    const last = useRef("nothing");
    const [, set] = useState(0);
    const shown = last.current;
    useEffect(() => void (last.current = "drawn"));
    onResize(() => set(0));
    return <p>{shown}</p>;
  },
  WaitsForData: () => {
    const [text, setText] = useState(null);
    const [handle] = useState(() => delayRender("data"));
    useEffect(() => void setTimeout(() => (setText("data"), continueRender(handle)), 50), [handle]);
    onResize(() => {});
    return <p>{text}</p>;
  },
  Moves: () => {
    onResize(() => moved.set(window.innerWidth));
    return <motion.p>still</motion.p>;
  },
  QueryHeard: () => {
    const [text, setText] = useState("no");
    useEffect(() => window.matchMedia("(min-width: 100px)").addEventListener("change", ({ matches }) => setText(`heard ${matches}`)), []);
    return <p>{text}</p>;
  },
  Throws: () => {
    useEffect(() => window.addEventListener("resize", () => { throw new Error("in the listener"); }));
    return <p>still</p>;
  },
  Large: () => {
    const [list] = useState(() => new Float32Array(1_100_000));
    onResize(() => {});
    return <p>{list.length}</p>;
  },
  EventPart: () => (onResize((event) => event.timeStamp), <p>still</p>),
  QueryPart: say(() => window.matchMedia("(hover)").media),
  QueryEvent: say(() => window.matchMedia("(hover)").addEventListener("click", () => {})),
  Writes: say(() => (window.innerWidth = 5)),
  WritesClass: () => (useEffect(() => void (document.documentElement.className = "dark")), <p>still</p>),
  AddsClass: () => (useEffect(() => document.documentElement.classList.add("dark")), <p>still</p>),
};
if (globalThis.asksEarly) window.innerWidth;

const sizes = { Values: [640, 360], Queries: [1920, 1080], Mobile: [640, 360], Square: [100, 100] };
const Root = () => {
  if (globalThis.rootAsks) window.innerWidth;
  return Object.entries(cases).map(([id, component]) => <Composition key={id} id={id} component={component} width={sizes[id]?.[0] ?? 1280} height={sizes[id]?.[1] ?? 720} fps={30} durationInFrames={24} />);
};
registerRoot(Root);
