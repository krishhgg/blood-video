// What a ResizeObserver tells, written down before the first run of record.mjs. Three answers of Chrome were different from what we had
// taken from the specification, and are marked with "Chrome". The scenes run in Chrome with react-dom, and in the tests here.
// https://drafts.csswg.org/resize-observer/#html-event-loop, "gather active observations" and "broadcast active observations"
import { createElement as h, useEffect, useRef } from "react";

const size = ({ contentRect: { x, y, width, height } }) => [x, y, width, height].join(" ");
/** Watches the elements with these names, from the first frame on. */
function useWatch(say, names, { told = () => {}, box } = {}) {
  const refs = useRef({});
  const observer = useRef(null);
  useEffect(() => {
    observer.current = new ResizeObserver((entries, self) => {
      say(entries.map((entry) => `${entry.target.getAttribute("id")} ${size(entry)}`).join(", ") + (self === observer.current ? "" : " (another observer)"));
      told(refs.current, entries);
    });
    for (const name of names) observer.current.observe(refs.current[name], box === undefined ? undefined : { box });
    return () => observer.current.disconnect();
  }, []);
  const box_ = (name, style, ...children) => h("div", { key: name, id: name, ref: (element) => { if (element !== null) refs.current[name] = element; }, style }, ...children);
  return [box_, refs, observer];
}
const px = (width, height, more = {}) => ({ width: `${width}px`, height: `${height}px`, ...more });

/** Each scene gets the frame and say(). `expected` has what was said in each frame. */
export const RESIZE = {
  "the first call, and then only for a change": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a", "b"]);
      return h("div", null, box("a", px(frame < 2 ? 10 : 20, 5)), box("b", px(7, 7)));
    },
    expected: [["a 0 0 10 5, b 0 0 7 7"], [], ["a 0 0 20 5"], []],
  },
  // Chrome. The specification starts with a size of 0 x 0, so an empty element would not be told.
  "the first call has an empty element too": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a", "b"]);
      return h("div", null, box("a", px(0, 0)), box("b", px(10, 10, { display: frame < 1 ? "none" : "block" })));
    },
    expected: [["a 0 0 0 0, b 0 0 0 0"], ["b 0 0 10 10"], []],
  },
  "a width without a height is a size": {
    scene: ({ say }) => {
      const [box] = useWatch(say, ["a"]);
      return h("div", null, box("a", px(10, 0)));
    },
    expected: [["a 0 0 10 0"], []],
  },
  "the content box starts after the padding, and does not change with it": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a"]);
      return h("div", null, box("a", px(10, 10, { boxSizing: "content-box", padding: `${3 + frame}px` })));
    },
    expected: [["a 3 3 10 10"], []],
  },
  "the border box changes with the padding": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a"], { box: "border-box", told: (_, [{ borderBoxSize, contentBoxSize }]) => say([borderBoxSize.length, borderBoxSize[0].inlineSize, borderBoxSize[0].blockSize, contentBoxSize[0].inlineSize, contentBoxSize[0].blockSize].join(" ")) });
      return h("div", null, box("a", px(10, 12, { boxSizing: "content-box", padding: `${3 + frame}px` })));
    },
    expected: [["a 3 3 10 12", "1 16 18 10 12"], ["a 4 4 10 12", "1 18 20 10 12"]],
  },
  "an element that goes away has no size": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a"]);
      return h("div", null, frame < 1 ? box("a", px(10, 10)) : null);
    },
    expected: [["a 0 0 10 10"], ["a 0 0 0 0"], []],
  },
  // The one in it is deeper, so it is told in the same step. The one around it has to wait for the next step, which comes before the next frame here.
  "a call that changes a deeper element": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a", "b"], { told: ({ b }, entries) => { if (entries.some(({ target }) => target.getAttribute("id") === "a")) b.style.width = "5px"; } });
      return h("div", null, box("a", px(10 + frame, 10), box("b", { height: "1px" })));
    },
    expected: [["a 0 0 10 10, b 0 0 10 1", "b 0 0 5 1"], ["a 0 0 11 10"], ["a 0 0 12 10"]],
  },
  "a call that changes the element around it": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a", "b"], { told: ({ a }, entries) => { if (entries.some(({ target }) => target.getAttribute("id") === "b")) a.style.height = "30px"; } });
      return h("div", null, box("a", { width: "10px", height: "10px" }, box("b", px(3, 3 + frame))));
    },
    expected: [["a 0 0 10 10, b 0 0 3 3", "a 0 0 10 30"], ["b 0 0 3 4"]],
  },
  // Chrome. By the specification, both times would begin anew.
  "to watch it again does nothing with the same box, and begins anew with another": {
    scene: ({ frame, say }) => {
      const [box, refs, observer] = useWatch(say, ["a", "b"]);
      useEffect(() => {
        if (frame === 1) observer.current.observe(refs.current.a);
        if (frame === 2) observer.current.observe(refs.current.a, { box: "border-box" });
      });
      return h("div", null, box("a", px(10, 10)), box("b", px(7, 7)));
    },
    expected: [["a 0 0 10 10, b 0 0 7 7"], [], ["a 0 0 10 10"], []],
  },
  "not any more": {
    scene: ({ frame, say }) => {
      const [box, refs, observer] = useWatch(say, ["a", "b"]);
      useEffect(() => {
        if (frame === 1) observer.current.unobserve(refs.current.a);
        if (frame === 3) observer.current.disconnect();
      });
      return h("div", null, box("a", px(10 + frame, 10)), box("b", px(7 + frame, 7)));
    },
    expected: [["a 0 0 10 10, b 0 0 7 7"], ["b 0 0 8 7"], ["b 0 0 9 7"], [], []],
  },
  "two observers, in the order in which they were made": {
    scene: ({ frame, say }) => {
      const [box] = useWatch((text) => say(`first: ${text}`), ["a"]);
      const [other] = useWatch((text) => say(`second: ${text}`), ["b"]);
      return h("div", null, other("b", px(7 + frame, 7)), box("a", px(10 + frame, 10)));
    },
    expected: [["first: a 0 0 10 10", "second: b 0 0 7 7"], ["first: a 0 0 11 10", "second: b 0 0 8 7"]],
  },
  // The jobs of promises run after each call, as after every callback: https://html.spec.whatwg.org/multipage/webappapis.html#clean-up-after-running-script
  "the jobs of promises run between two observers": {
    scene: ({ say }) => {
      const [box] = useWatch((text) => { say(`first: ${text}`); Promise.resolve().then(() => say("job")); }, ["a"]);
      const [other] = useWatch((text) => say(`second: ${text}`), ["b"]);
      return h("div", null, box("a", px(10, 10)), other("b", px(7, 7)));
    },
    expected: [["first: a 0 0 10 10", "job", "second: b 0 0 7 7"], []],
  },
  "an observer that stops a later one": {
    scene: ({ say }) => {
      const later = useRef(null);
      const [box] = useWatch((text) => { say(`first: ${text}`); later.current.current.disconnect(); }, ["a"]);
      const [other, , observer] = useWatch((text) => say(`second: ${text}`), ["b"]);
      later.current = observer;
      return h("div", null, box("a", px(10, 10)), other("b", px(7, 7)));
    },
    expected: [["first: a 0 0 10 10"], []],
  },
  // Chrome. By the specification, only disconnect() empties the list of what is to be told.
  "an observer that takes the element from a later one": {
    scene: ({ say }) => {
      const later = useRef(null);
      const [box] = useWatch((text) => { say(`first: ${text}`); const [refs, observer] = later.current; observer.current.unobserve(refs.current.b); }, ["a"]);
      const [other, refs, observer] = useWatch((text) => say(`second: ${text}`), ["b"]);
      later.current = [refs, observer];
      return h("div", null, box("a", px(10, 10)), other("b", px(7, 7)));
    },
    expected: [["first: a 0 0 10 10"], []],
  },
  "an observer that takes one of two elements from a later one": {
    scene: ({ say }) => {
      const later = useRef(null);
      const [box] = useWatch((text) => { say(`first: ${text}`); const [refs, observer] = later.current; observer.current.unobserve(refs.current.b); }, ["a"]);
      const [other, refs, observer] = useWatch((text) => say(`second: ${text}`), ["b", "c"]);
      later.current = [refs, observer];
      return h("div", null, box("a", px(10, 10)), other("b", px(7, 7)), other("c", px(8, 8)));
    },
    expected: [["first: a 0 0 10 10", "second: c 0 0 8 8"], []],
  },
  // There is no new layout between two calls, unless the project asks for a size. The element is as deep as the first, so the change waits.
  "an observer that changes the element of a later one": {
    scene: ({ say }) => {
      const later = useRef(null);
      const [box] = useWatch((text) => { say(`first: ${text}`); later.current.current.b.style.width = "9px"; }, ["a"]);
      const [other, refs] = useWatch((text) => say(`second: ${text}`), ["b"]);
      later.current = refs;
      return h("div", null, box("a", px(10, 10)), other("b", px(7, 7)));
    },
    expected: [["first: a 0 0 10 10", "second: b 0 0 7 7", "second: b 0 0 9 7"], []],
  },
  "an observer that changes the element of a later one and asks for its size": {
    scene: ({ say }) => {
      const later = useRef(null);
      const [box] = useWatch((text) => { const { b } = later.current.current; b.style.width = "9px"; say(`first: ${text}, then ${b.offsetWidth}`); }, ["a"]);
      const [other, refs] = useWatch((text) => say(`second: ${text}`), ["b"]);
      later.current = refs;
      return h("div", null, box("a", px(10, 10)), other("b", px(7, 7)));
    },
    expected: [["first: a 0 0 10 10, then 9", "second: b 0 0 9 7"], []],
  },
  "what is not allowed": {
    scene: ({ say }) => {
      useEffect(() => {
        const nameOf = (run) => { try { run(); return "nothing"; } catch (error) { return error.name; } };
        const one = new ResizeObserver(() => {});
        say([() => new ResizeObserver(), () => new ResizeObserver(5), () => ResizeObserver(() => {}), () => one.observe(null), () => one.observe({}), () => one.observe(document.createElement("div"), { box: "x" }), () => one.unobserve(document.createElement("div"))].map(nameOf).join(" "));
      }, []);
      return h("div");
    },
    expected: [["TypeError TypeError TypeError TypeError TypeError TypeError nothing"]],
  },
};
